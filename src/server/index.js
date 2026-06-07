import express from 'express';
import cors from 'cors';
import { timingSafeEqual } from 'crypto';
import { startScheduler } from './engine/scheduler.js';
import eventsRouter from './routes/events.js';
import logsRouter from './routes/logs.js';
import clientsRouter from './routes/clients.js';
import triggerRouter from './routes/trigger.js';

const app = express();
const PORT = process.env.API_PORT || 4001;

app.use(cors({ origin: process.env.ALLOWED_ORIGIN || 'http://localhost:4000' }));
app.use(express.json());

// API_SECRET が設定されている場合のみ Bearer 認証を強制 (ネットワーク公開時用)
// 除外: /api/health と Webhookトリガー受信 (URL内secretで認証済み)
const API_SECRET = process.env.API_SECRET;
if (API_SECRET) {
  const secretBuf = Buffer.from(API_SECRET);
  app.use((req, res, next) => {
    if (req.path === '/api/health') return next();
    if (req.method === 'POST' && /^\/api\/trigger\/[0-9a-f]{32}$/.test(req.path)) return next();

    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    const tokenBuf = Buffer.from(token);
    const ok = tokenBuf.length === secretBuf.length && timingSafeEqual(tokenBuf, secretBuf);
    if (!ok) return res.status(401).json({ error: 'unauthorized' });
    next();
  });
  console.log('[api] Bearer auth enabled (API_SECRET set)');
}

app.use('/api/events', eventsRouter);
app.use('/api/logs', logsRouter);
app.use('/api/clients', clientsRouter);
app.use('/api/trigger', triggerRouter);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime(), name: 'agent-calendar' });
});

app.listen(PORT, () => {
  console.log(`[api] listening on :${PORT}`);
  startScheduler();
});

export default app;
