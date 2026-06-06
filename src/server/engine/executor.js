import { spawn } from 'child_process';
import { getDb } from '../db/index.js';
import { v4 as uuidv4 } from 'uuid';
import { expandVariables } from './variables.js';
import { sendLineNotification } from '../notifications/line.js';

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

  console.log(`[executor] starting run ${run.id}: ${run.title} (${run.type})`);

  try {
    let result;
    if (run.type === 'claude') {
      result = await executeClaudeRun(run);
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
          ? `[cal-webhook] 完了: ${run.title} (${(duration/1000).toFixed(1)}s)`
          : `[cal-webhook] 失敗: ${run.title}\n${result.stderr?.slice(0, 200) || ''}`,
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
      await sendLineNotification(`[cal-webhook] エラー: ${run.title}\n${err.message}`, false);
    }

    console.error(`[executor] run ${run.id} error:`, err);
  }
}

async function executeClaudeRun(run) {
  const prompt = expandVariables(run.prompt || '', run);

  // セキュリティ: プロンプトは内部テンプレートから展開したもののみ
  // 外部Webhook payloadを直接プロンプトに入れない

  return new Promise((resolve, reject) => {
    const timeout = (run.timeout_seconds || 300) * 1000;

    // サーバー別の claude パス設定
    const claudePath = process.env[`CLAUDE_PATH_${run.server}`] || 'claude';

    const proc = spawn(claudePath, ['-p', prompt], {
      env: { ...process.env, CLAUDE_NO_COLOR: '1' },
      timeout,
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', d => { stdout += d.toString(); });
    proc.stderr.on('data', d => { stderr += d.toString(); });

    proc.on('close', exitCode => {
      // claude -p の usage 情報をパース
      const tokenMatch = stdout.match(/input_tokens[:\s]+(\d+)/);
      const outputMatch = stdout.match(/output_tokens[:\s]+(\d+)/);
      const costMatch = stdout.match(/cost[:\s]+\$?([\d.]+)/);

      resolve({
        stdout,
        stderr,
        exitCode: exitCode ?? 0,
        tokenInput: tokenMatch ? parseInt(tokenMatch[1]) : null,
        tokenOutput: outputMatch ? parseInt(outputMatch[1]) : null,
        costUsd: costMatch ? parseFloat(costMatch[1]) : null,
      });
    });

    proc.on('error', reject);
  });
}

async function executeWebhookRun(run) {
  const body = run.webhook_body ? expandVariables(run.webhook_body, run) : '{}';

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'cal-webhook/0.1',
  };
  if (run.webhook_secret) {
    headers['Authorization'] = `Bearer ${run.webhook_secret}`;
  }

  const startTime = Date.now();

  try {
    const res = await fetch(run.webhook_url, {
      method: run.webhook_method || 'POST',
      headers,
      body: run.webhook_method !== 'GET' ? body : undefined,
      signal: AbortSignal.timeout((run.timeout_seconds || 30) * 1000),
    });

    const text = await res.text();
    const duration = Date.now() - startTime;

    return {
      stdout: text,
      stderr: '',
      exitCode: res.ok ? 0 : 1,
    };
  } catch (err) {
    return {
      stdout: '',
      stderr: err.message,
      exitCode: 1,
    };
  }
}
