import { Router } from 'express';
import { getDb } from '../db/index.js';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

router.get('/', (req, res) => {
  const db = getDb();
  const clients = db.prepare('SELECT * FROM clients ORDER BY name').all();
  res.json(clients);
});

router.post('/', (req, res) => {
  const db = getDb();
  const { name, slug, color } = req.body;
  if (!name || !slug) return res.status(400).json({ error: 'name and slug required' });

  const id = uuidv4();
  db.prepare('INSERT INTO clients (id, name, slug, color) VALUES (?, ?, ?, ?)')
    .run(id, name, slug, color || '#3b82f6');

  res.status(201).json(db.prepare('SELECT * FROM clients WHERE id = ?').get(id));
});

router.patch('/:id', (req, res) => {
  const db = getDb();
  const { name, color } = req.body;
  db.prepare('UPDATE clients SET name = COALESCE(?, name), color = COALESCE(?, color) WHERE id = ?')
    .run(name ?? null, color ?? null, req.params.id);
  res.json(db.prepare('SELECT * FROM clients WHERE id = ?').get(req.params.id));
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM clients WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
