import { spawn } from 'child_process';
import { lookup } from 'dns/promises';
import net from 'net';
import { getDb } from '../db/index.js';
import { v4 as uuidv4 } from 'uuid';
import { expandVariables } from './variables.js';
import { sendLineNotification } from '../notifications/line.js';

// custom runner のパス検証: 絶対パス + 安全な文字のみ (コマンドインジェクション防止)
const RUNNER_PATH_RE = /^\/[\w./-]+$/;

export function validateRunnerPath(runnerPath) {
  if (!runnerPath) {
    throw new Error('custom runner requires runner_path');
  }
  if (runnerPath.includes('..') || !RUNNER_PATH_RE.test(runnerPath)) {
    throw new Error(`invalid runner_path: must be an absolute path with [A-Za-z0-9_./-] only`);
  }
  return runnerPath;
}

// SSRF対策: webhook先がプライベートIPに解決される場合は拒否
// ローカルのn8n等を呼びたい場合は ALLOW_PRIVATE_WEBHOOKS=1 で明示的に許可
function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) return isPrivateIp(lower.slice(7));
    return false;
  }
  const o = ip.split('.').map(Number);
  if (o.length !== 4 || o.some(n => Number.isNaN(n))) return true;
  if (o[0] === 0 || o[0] === 10 || o[0] === 127) return true;
  if (o[0] === 172 && o[1] >= 16 && o[1] <= 31) return true;
  if (o[0] === 192 && o[1] === 168) return true;
  if (o[0] === 169 && o[1] === 254) return true;
  return false;
}

async function assertSafeWebhookUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`invalid webhook URL: ${rawUrl}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`unsupported webhook protocol: ${url.protocol}`);
  }
  if (process.env.ALLOW_PRIVATE_WEBHOOKS === '1') return;

  const host = url.hostname;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error(`webhook to private host blocked: ${host} (set ALLOW_PRIVATE_WEBHOOKS=1 to allow)`);
  }
  const addrs = net.isIP(host)
    ? [{ address: host }]
    : await lookup(host, { all: true });
  for (const a of addrs) {
    if (isPrivateIp(a.address)) {
      throw new Error(`webhook resolves to private IP ${a.address}, blocked (set ALLOW_PRIVATE_WEBHOOKS=1 to allow)`);
    }
  }
}

// 各AI CLIの引数構造とトークン解析定義
const RUNNERS = {
  claude: {
    cmd: (server) => process.env[`CLAUDE_PATH_${server}`] || 'claude',
    args: (prompt) => ['-p', prompt],
    env: { CLAUDE_NO_COLOR: '1' },
    parseTokens: (stdout) => ({
      tokenInput:  parseInt(stdout.match(/input_tokens[:\s]+(\d+)/)?.[1], 10) || null,
      tokenOutput: parseInt(stdout.match(/output_tokens[:\s]+(\d+)/)?.[1], 10) || null,
      costUsd:     parseFloat(stdout.match(/cost[:\s]+\$?([\d.]+)/)?.[1]) || null,
    }),
  },
  codex: {
    cmd: (server) => process.env[`CODEX_PATH_${server}`] || 'codex',
    args: (prompt) => ['--quiet', prompt],
    env: {},
    parseTokens: () => ({ tokenInput: null, tokenOutput: null, costUsd: null }),
  },
  gemini: {
    cmd: (server) => process.env[`GEMINI_PATH_${server}`] || 'gemini',
    args: (prompt) => ['-p', prompt],
    env: { GEMINI_NO_COLOR: '1' },
    parseTokens: (stdout) => ({
      tokenInput:  parseInt(stdout.match(/promptTokenCount[:\s]+(\d+)/)?.[1], 10) || null,
      tokenOutput: parseInt(stdout.match(/candidatesTokenCount[:\s]+(\d+)/)?.[1], 10) || null,
      costUsd: null,
    }),
  },
  grok: {
    cmd: (server) => process.env[`GROK_PATH_${server}`] || 'grok',
    args: (prompt) => ['--prompt', prompt],
    env: {},
    parseTokens: () => ({ tokenInput: null, tokenOutput: null, costUsd: null }),
  },
  custom: {
    cmd: (server, run) => validateRunnerPath(run.runner_path),
    args: (prompt) => [prompt],
    env: {},
    parseTokens: () => ({ tokenInput: null, tokenOutput: null, costUsd: null }),
  },
};

export async function executeRun(run) {
  const db = getDb();

  // 二重実行防止: locked_at をセット (CASスタイル)
  const lockResult = db.prepare(`
    UPDATE scheduled_runs
    SET locked_at = datetime('now'), status = 'running'
    WHERE id = ? AND locked_at IS NULL AND status = 'pending'
  `).run(run.id);

  if (lockResult.changes === 0) {
    console.log(`[executor] run ${run.id} already locked, skipping`);
    return;
  }

  const startTime = Date.now();
  const logId = uuidv4();
  const label = `${run.title} [${run.runner || run.type}]`;

  console.log(`[executor] starting run ${run.id}: ${label}`);

  try {
    let result;
    if (run.type === 'ai') {
      result = await executeAiRun(run);
    } else if (run.type === 'webhook') {
      result = await executeWebhookRun(run);
    } else {
      throw new Error(`unknown type: ${run.type}`);
    }

    const duration = Date.now() - startTime;

    db.prepare(`
      INSERT INTO execution_logs (id, run_id, stdout, stderr, exit_code, duration_ms, token_input, token_output, cost_usd)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(logId, run.id, result.stdout, result.stderr, result.exitCode,
           duration, result.tokenInput ?? null, result.tokenOutput ?? null, result.costUsd ?? null);

    const success = result.exitCode === 0;
    db.prepare(`UPDATE scheduled_runs SET status = ? WHERE id = ?`)
      .run(success ? 'success' : 'failed', run.id);

    if (process.env.LINE_NOTIFY_TOKEN) {
      await sendLineNotification(
        success
          ? `[Agent Calendar] 完了: ${label} (${(duration/1000).toFixed(1)}s)`
          : `[Agent Calendar] 失敗: ${label}\n${result.stderr?.slice(0, 200) || ''}`,
        success
      );
    }

    console.log(`[executor] run ${run.id} ${success ? 'succeeded' : 'failed'} in ${duration}ms`);
  } catch (err) {
    const duration = Date.now() - startTime;
    db.prepare(`
      INSERT INTO execution_logs (id, run_id, stderr, exit_code, duration_ms)
      VALUES (?, ?, ?, ?, ?)
    `).run(logId, run.id, err.message, -1, duration);

    db.prepare(`UPDATE scheduled_runs SET status = 'failed' WHERE id = ?`).run(run.id);

    if (process.env.LINE_NOTIFY_TOKEN) {
      await sendLineNotification(`[Agent Calendar] エラー: ${label}\n${err.message}`, false);
    }

    console.error(`[executor] run ${run.id} error:`, err);
  }
}

async function executeAiRun(run) {
  const prompt = expandVariables(run.prompt || '', run);
  const runnerKey = run.runner || 'claude';
  const def = RUNNERS[runnerKey];
  if (!def) {
    throw new Error(`unknown runner: ${runnerKey}`);
  }

  return new Promise((resolve, reject) => {
    const timeout = (run.timeout_seconds || 300) * 1000;
    const cmd = def.cmd(run.server || '1', run);
    const args = def.args(prompt);

    const proc = spawn(cmd, args, {
      env: { ...process.env, ...def.env },
      timeout,
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', d => { stdout += d.toString(); });
    proc.stderr.on('data', d => { stderr += d.toString(); });

    proc.on('close', exitCode => {
      const tokens = def.parseTokens(stdout, stderr);
      resolve({ stdout, stderr, exitCode: exitCode ?? 0, ...tokens });
    });

    proc.on('error', reject);
  });
}

async function executeWebhookRun(run) {
  await assertSafeWebhookUrl(run.webhook_url);
  const body = run.webhook_body ? expandVariables(run.webhook_body, run) : '{}';

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'agent-calendar/0.1',
  };
  if (run.webhook_secret) {
    headers['Authorization'] = `Bearer ${run.webhook_secret}`;
  }

  try {
    const res = await fetch(run.webhook_url, {
      method: run.webhook_method || 'POST',
      headers,
      body: run.webhook_method !== 'GET' ? body : undefined,
      signal: AbortSignal.timeout((run.timeout_seconds || 30) * 1000),
    });

    return {
      stdout: await res.text(),
      stderr: '',
      exitCode: res.ok ? 0 : 1,
      tokenInput: null,
      tokenOutput: null,
      costUsd: null,
    };
  } catch (err) {
    return { stdout: '', stderr: err.message, exitCode: 1, tokenInput: null, tokenOutput: null, costUsd: null };
  }
}
