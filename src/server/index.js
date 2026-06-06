import express from 'express';
import cors from 'cors';
import { startScheduler } from './engine/scheduler.js';
import eventsRouter from './routes/events.js';
import logsRouter from './routes/logs.js';
import clientsRouter from './routes/clients.js';
import triggerRouter from './routes/trigger.js';

const app = express();
const PORT = process.env.API_PORT || 4001;

app.use(cors({ origin: process.env.ALLOWED_ORIGIN || 'http://localhost:4000' }));
app.use(express.json());

app.use('/api/events', eventsRouter);
app.use('/api/logs', logsRouter);
app.use('/api/clients', clientsRouter);
app.use('/api/trigger', triggerRouter);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime(), name: 'claude-calendar' });
});

app.listen(PORT, () => {
  console.log(`[api] listening on :${PORT}`);
  startScheduler();
});

export default app;
