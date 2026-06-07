#!/usr/bin/env node
/**
 * Agent Calendar MCP server
 * Claude Code から会話でスケジュール管理ができる
 */

const API_BASE = process.env.AGENT_CALENDAR_API || 'http://localhost:4001';
const API_SECRET = process.env.AGENT_CALENDAR_API_SECRET || '';

// MCP stdio protocol
process.stdin.setEncoding('utf-8');

const TOOLS = [
  {
    name: 'list_events',
    description: 'スケジュール済みイベント一覧を取得する。クライアント別フィルタ可能',
    inputSchema: {
      type: 'object',
      properties: {
        client_id: { type: 'string', description: 'クライアントIDでフィルタ (省略可)' },
      },
    },
  },
  {
    name: 'create_event',
    description: 'スケジュールイベントを作成する',
    inputSchema: {
      type: 'object',
      required: ['title', 'type', 'client_id'],
      properties: {
        title: { type: 'string' },
        type: { type: 'string', enum: ['ai', 'webhook'] },
        client_id: { type: 'string' },
        prompt: { type: 'string', description: 'ai タイプ時のプロンプト ({{date}}等の変数が使える)' },
        runner: { type: 'string', enum: ['claude', 'codex', 'gemini', 'grok', 'custom'], description: 'AI CLI の種類 (デフォルト: claude)' },
        runner_path: { type: 'string', description: 'custom runner 時のコマンド絶対パス' },
        webhook_url: { type: 'string' },
        cron_expr: { type: 'string', description: 'cron式 例: "0 9 * * 1-5" (平日9時)' },
        server: { type: 'string', description: '実行サーバー: 1/2/3/4' },
        enabled: { type: 'boolean' },
      },
    },
  },
  {
    name: 'update_event',
    description: 'イベントを更新する',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        prompt: { type: 'string' },
        runner: { type: 'string', enum: ['claude', 'codex', 'gemini', 'grok', 'custom'] },
        runner_path: { type: 'string' },
        cron_expr: { type: 'string' },
        enabled: { type: 'boolean' },
        webhook_url: { type: 'string' },
        server: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_event',
    description: 'イベントを削除する',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
      },
    },
  },
  {
    name: 'toggle_event',
    description: 'イベントの有効/無効を切り替える',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        enabled: { type: 'boolean', description: '省略すると現在の状態を反転' },
      },
    },
  },
  {
    name: 'list_logs',
    description: '実行ログを取得する',
    inputSchema: {
      type: 'object',
      properties: {
        event_id: { type: 'string' },
        status: { type: 'string', enum: ['success', 'failed', 'running', 'pending'] },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'run_now',
    description: 'イベントを今すぐ手動実行する',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
      },
    },
  },
  {
    name: 'list_clients',
    description: 'クライアント一覧を取得する',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_client',
    description: 'クライアントを作成する',
    inputSchema: {
      type: 'object',
      required: ['name', 'slug'],
      properties: {
        name: { type: 'string' },
        slug: { type: 'string' },
        color: { type: 'string', description: 'カラーコード例: #3b82f6' },
      },
    },
  },
];

async function callApi(method, path, body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (API_SECRET) opts.headers['Authorization'] = `Bearer ${API_SECRET}`;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${API_BASE}${path}`, opts);
  return res.json();
}

async function handleTool(name, args) {
  switch (name) {
    case 'list_events': {
      const qs = args.client_id ? `?${new URLSearchParams({ client_id: args.client_id })}` : '';
      const events = await callApi('GET', `/api/events${qs}`);
      return JSON.stringify(events, null, 2);
    }
    case 'create_event': {
      const result = await callApi('POST', '/api/events', args);
      return `作成しました: ${result.id}\n${JSON.stringify(result, null, 2)}`;
    }
    case 'update_event': {
      const { id, ...rest } = args;
      const result = await callApi('PATCH', `/api/events/${id}`, rest);
      return `更新しました:\n${JSON.stringify(result, null, 2)}`;
    }
    case 'delete_event': {
      await callApi('DELETE', `/api/events/${args.id}`);
      return `削除しました: ${args.id}`;
    }
    case 'toggle_event': {
      const event = await callApi('GET', `/api/events/${args.id}`);
      const newEnabled = args.enabled !== undefined ? args.enabled : !event.enabled;
      await callApi('PATCH', `/api/events/${args.id}`, { enabled: newEnabled ? 1 : 0 });
      return `${args.id} を ${newEnabled ? '有効' : '無効'} にしました`;
    }
    case 'list_logs': {
      const qs = new URLSearchParams();
      if (args.event_id) qs.set('event_id', args.event_id);
      if (args.status) qs.set('status', args.status);
      if (args.limit) qs.set('limit', args.limit);
      const result = await callApi('GET', `/api/logs?${qs}`);
      return JSON.stringify(result, null, 2);
    }
    case 'run_now': {
      const result = await callApi('POST', `/api/events/${args.id}/run`);
      return `手動実行を開始しました: run_id=${result.run_id}`;
    }
    case 'list_clients': {
      const clients = await callApi('GET', '/api/clients');
      return JSON.stringify(clients, null, 2);
    }
    case 'create_client': {
      const result = await callApi('POST', '/api/clients', args);
      return `作成しました: ${result.id}\n${JSON.stringify(result, null, 2)}`;
    }
    default:
      return `unknown tool: ${name}`;
  }
}

let buffer = '';

process.stdin.on('data', async chunk => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop();

  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      const response = await processMessage(msg);
      if (response) {
        process.stdout.write(JSON.stringify(response) + '\n');
      }
    } catch (err) {
      process.stderr.write(`[mcp] parse error: ${err.message}\n`);
    }
  }
});

async function processMessage(msg) {
  const { id, method, params } = msg;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'agent-calendar', version: '0.1.0' },
      },
    };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }

  if (method === 'tools/call') {
    const { name, arguments: args } = params;
    try {
      const text = await handleTool(name, args || {});
      return {
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text }] },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text: `エラー: ${err.message}` }], isError: true },
      };
    }
  }

  return { jsonrpc: '2.0', id, result: {} };
}
