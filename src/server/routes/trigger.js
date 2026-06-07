import { Router } from 'express';
import { getDb } from '../db/index.js';
import { executeRun } from '../engine/executor.js';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// 外部からのWebhookトリガー受信
// POST /api/trigger/:secret
router.post('/:secret', async (req, res) => {
  const db = getDb();

  // カラムを明示指定 (wt.* + ce.* だと id / created_at が衝突して上書きされる)
  const trigger = db.prepare(`
    SELECT wt.event_id,
           ce.title, ce.type, ce.prompt, ce.runner, ce.runner_path,
           ce.webhook_url, ce.webhook_method, ce.webhook_secret, ce.webhook_body,
           ce.server, ce.require_approval, ce.timezone, ce.client_id
    FROM webhook_triggers wt
    JOIN calendar_events ce ON wt.event_id = ce.id
    WHERE wt.secret = ? AND ce.enabled = 1
  `).get(req.params.secret);

  if (!trigger) {
    return res.status(404).json({ error: 'trigger not found or disabled' });
  }

  // トリガー統計更新
  db.prepare(`
    UPDATE webhook_triggers
    SET last_called_at = datetime('now'), call_count = call_count + 1
    WHERE secret = ?
  `).run(req.params.secret);

  // scheduled_run を作成して実行
  const runId = uuidv4();
  const scheduledAt = new Date().toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');

  db.prepare(`
    INSERT INTO scheduled_runs (id, event_id, scheduled_at, status)
    VALUES (?, ?, ?, 'pending')
  `).run(runId, trigger.event_id, scheduledAt);

  const run = {
    ...trigger,
    id: runId,
    scheduled_at: scheduledAt,
    title: trigger.title,
  };

  executeRun(run).catch(err => console.error('[trigger]', err));

  res.json({ ok: true, run_id: runId });
});

// Webhook triggerの一覧・作成
router.get('/', (req, res) => {
  const db = getDb();
  res.json(db.prepare('SELECT wt.*, ce.title as event_title FROM webhook_triggers wt JOIN calendar_events ce ON wt.event_id = ce.id').all());
});

router.post('/create', (req, res) => {
  const db = getDb();
  const { event_id, description } = req.body;
  if (!event_id) return res.status(400).json({ error: 'event_id required' });

  const id = uuidv4();
  const secret = uuidv4().replace(/-/g, '');

  db.prepare('INSERT INTO webhook_triggers (id, event_id, secret, description) VALUES (?, ?, ?, ?)')
    .run(id, event_id, secret, description ?? null);

  res.status(201).json({ id, secret, url: `/api/trigger/${secret}` });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM webhook_triggers WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
