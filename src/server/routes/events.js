import { Router } from 'express';
import { getDb } from '../db/index.js';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

const ALLOWED_RUNNERS = ['claude', 'codex', 'gemini', 'grok', 'custom'];
const ALLOWED_TYPES = ['ai', 'webhook'];
const RUNNER_PATH_RE = /^\/[\w./-]+$/;

// runner / runner_path / type の入力検証 (不正値は executor まで届かせない)
function validateEventInput(body) {
  if (body.type !== undefined && !ALLOWED_TYPES.includes(body.type)) {
    return `type must be one of: ${ALLOWED_TYPES.join(', ')}`;
  }
  if (body.runner !== undefined && !ALLOWED_RUNNERS.includes(body.runner)) {
    return `runner must be one of: ${ALLOWED_RUNNERS.join(', ')}`;
  }
  if (body.runner_path !== undefined && body.runner_path !== null && body.runner_path !== '') {
    if (body.runner_path.includes('..') || !RUNNER_PATH_RE.test(body.runner_path)) {
      return 'runner_path must be an absolute path with [A-Za-z0-9_./-] only';
    }
  }
  if (body.runner === 'custom' && !body.runner_path) {
    return 'runner_path is required when runner is custom';
  }
  return null;
}

// イベント一覧 (FullCalendar feed形式も兼ねる)
router.get('/', (req, res) => {
  const db = getDb();
  const { client_id, start, end } = req.query;

  let query = `
    SELECT ce.*, c.name as client_name, c.color as client_color
    FROM calendar_events ce
    JOIN clients c ON ce.client_id = c.id
    WHERE 1=1
  `;
  const params = [];

  if (client_id) {
    query += ' AND ce.client_id = ?';
    params.push(client_id);
  }

  const events = db.prepare(query).all(...params);

  // FullCalendar形式に変換
  const fcEvents = events.map(e => toFullCalendarEvent(e));
  res.json(fcEvents);
});

// イベント取得
router.get('/:id', (req, res) => {
  const db = getDb();
  const event = db.prepare(`
    SELECT ce.*, c.name as client_name
    FROM calendar_events ce
    JOIN clients c ON ce.client_id = c.id
    WHERE ce.id = ?
  `).get(req.params.id);

  if (!event) return res.status(404).json({ error: 'not found' });
  res.json(event);
});

// イベント作成
router.post('/', (req, res) => {
  const db = getDb();
  const {
    client_id, title, description, type,
    prompt, runner, runner_path, server,
    webhook_url, webhook_method, webhook_secret, webhook_body,
    cron_expr, timezone, repeat_type, start_at,
    require_approval, enabled,
  } = req.body;

  if (!title || !type || !client_id) {
    return res.status(400).json({ error: 'title, type, client_id are required' });
  }

  const validationError = validateEventInput(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const id = uuidv4();
  db.prepare(`
    INSERT INTO calendar_events
      (id, client_id, title, description, type,
       prompt, runner, runner_path, server,
       webhook_url, webhook_method, webhook_secret, webhook_body,
       cron_expr, timezone, repeat_type, start_at,
       require_approval, enabled)
    VALUES (?,?,?,?,?, ?,?,?,?, ?,?,?,?, ?,?,?,?, ?,?)
  `).run(
    id, client_id, title, description ?? null, type,
    prompt ?? null, runner ?? 'claude', runner_path ?? null, server ?? '1',
    webhook_url ?? null, webhook_method ?? 'POST', webhook_secret ?? null, webhook_body ?? null,
    cron_expr ?? '0 9 * * 1-5', timezone ?? 'Asia/Tokyo', repeat_type ?? 'cron', start_at ?? null,
    require_approval ? 1 : 0, enabled !== false ? 1 : 0
  );

  const created = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id);
  res.status(201).json(created);
});

// イベント更新
router.patch('/:id', (req, res) => {
  const db = getDb();
  const event = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(req.params.id);
  if (!event) return res.status(404).json({ error: 'not found' });

  const validationError = validateEventInput(req.body);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const allowed = [
    'title', 'description', 'type', 'prompt', 'server',
    'runner', 'runner_path',
    'webhook_url', 'webhook_method', 'webhook_secret', 'webhook_body',
    'cron_expr', 'timezone', 'repeat_type', 'start_at',
    'require_approval', 'enabled', 'client_id',
  ];

  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'no fields to update' });
  }

  updates.updated_at = new Date().toISOString();
  const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(', ');

  db.prepare(`UPDATE calendar_events SET ${setClauses} WHERE id = ?`)
    .run(...Object.values(updates), req.params.id);

  const updated = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(req.params.id);
  res.json(updated);
});

// イベント削除
router.delete('/:id', (req, res) => {
  const db = getDb();
  const result = db.prepare('DELETE FROM calendar_events WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

// 手動実行
router.post('/:id/run', async (req, res) => {
  const db = getDb();
  const event = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(req.params.id);
  if (!event) return res.status(404).json({ error: 'not found' });

  const { executeRun } = await import('../engine/executor.js');
  const { v4: uuid } = await import('uuid');

  const runId = uuid();
  const scheduledAt = new Date().toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');

  db.prepare(`
    INSERT INTO scheduled_runs (id, event_id, scheduled_at, status)
    VALUES (?, ?, ?, 'pending')
  `).run(runId, event.id, scheduledAt);

  const run = db.prepare(`
    SELECT sr.*, ce.title, ce.type, ce.prompt, ce.runner, ce.runner_path,
           ce.webhook_url, ce.webhook_method, ce.webhook_secret, ce.webhook_body,
           ce.server, ce.require_approval, ce.timezone, ce.client_id
    FROM scheduled_runs sr
    JOIN calendar_events ce ON sr.event_id = ce.id
    WHERE sr.id = ?
  `).get(runId);

  executeRun(run).catch(err => console.error('[manual run]', err));

  res.json({ run_id: runId, status: 'started' });
});

function toFullCalendarEvent(e) {
  return {
    id: e.id,
    title: e.title,
    backgroundColor: e.client_color || '#3b82f6',
    borderColor: e.client_color || '#3b82f6',
    textColor: '#fff',
    extendedProps: {
      type: e.type,
      cron_expr: e.cron_expr,
      enabled: e.enabled === 1,
      client_name: e.client_name,
      client_id: e.client_id,
      prompt: e.prompt,
      runner: e.runner,
      runner_path: e.runner_path,
      webhook_url: e.webhook_url,
      require_approval: e.require_approval === 1,
      server: e.server,
    },
  };
}

export default router;
