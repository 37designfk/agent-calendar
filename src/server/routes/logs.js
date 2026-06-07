import { Router } from 'express';
import { getDb } from '../db/index.js';

const router = Router();

// 実行ログ一覧
router.get('/', (req, res) => {
  const db = getDb();
  const { event_id, status, limit = 50, offset = 0 } = req.query;

  let query = `
    SELECT
      el.*,
      sr.scheduled_at, sr.status as run_status,
      ce.title as event_title, ce.type as event_type,
      c.name as client_name
    FROM execution_logs el
    JOIN scheduled_runs sr ON el.run_id = sr.id
    JOIN calendar_events ce ON sr.event_id = ce.id
    JOIN clients c ON ce.client_id = c.id
    WHERE 1=1
  `;
  const params = [];

  if (event_id) {
    query += ' AND sr.event_id = ?';
    params.push(event_id);
  }
  if (status) {
    query += ' AND sr.status = ?';
    params.push(status);
  }

  query += ' ORDER BY el.created_at DESC LIMIT ? OFFSET ?';
  params.push(Math.min(parseInt(limit, 10) || 50, 500), parseInt(offset, 10) || 0);

  const logs = db.prepare(query).all(...params);
  const total = db.prepare(`
    SELECT COUNT(*) as count FROM execution_logs el
    JOIN scheduled_runs sr ON el.run_id = sr.id
    JOIN calendar_events ce ON sr.event_id = ce.id
    ${event_id ? 'WHERE sr.event_id = ?' : ''}
  `).get(...(event_id ? [event_id] : []));

  res.json({ logs, total: total.count });
});

// scheduled_runs 一覧
router.get('/runs', (req, res) => {
  const db = getDb();
  const { status, event_id, limit = 100 } = req.query;

  let query = `
    SELECT sr.*, ce.title, ce.type, c.name as client_name
    FROM scheduled_runs sr
    JOIN calendar_events ce ON sr.event_id = ce.id
    JOIN clients c ON ce.client_id = c.id
    WHERE 1=1
  `;
  const params = [];

  if (status) { query += ' AND sr.status = ?'; params.push(status); }
  if (event_id) { query += ' AND sr.event_id = ?'; params.push(event_id); }

  query += ' ORDER BY sr.scheduled_at DESC LIMIT ?';
  params.push(Math.min(parseInt(limit, 10) || 100, 500));

  res.json(db.prepare(query).all(...params));
});

export default router;
