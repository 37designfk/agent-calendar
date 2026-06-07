import cron from 'node-cron';
import { getDb } from '../db/index.js';
import { executeRun } from './executor.js';
import { expandCronEvents } from './expander.js';
import { v4 as uuidv4 } from 'uuid';

let schedulerTask = null;

export function startScheduler() {
  if (schedulerTask) return;

  // 1分ごとにポーリング
  schedulerTask = cron.schedule('* * * * *', async () => {
    try {
      await tick();
    } catch (err) {
      console.error('[scheduler] tick error:', err);
    }
  });

  console.log('[scheduler] started');
}

export function stopScheduler() {
  if (schedulerTask) {
    schedulerTask.stop();
    schedulerTask = null;
    console.log('[scheduler] stopped');
  }
}

// 1分ごとの処理
async function tick() {
  const db = getDb();
  const now = new Date();
  const windowStart = toUtcString(now);
  const windowEnd = toUtcString(new Date(now.getTime() + 60_000));

  // 有効なイベントのcron式を評価してscheduled_runsを生成
  const events = db.prepare(`
    SELECT * FROM calendar_events WHERE enabled = 1
  `).all();

  for (const event of events) {
    await expandCronEvents(event, windowStart, windowEnd);
  }

  // pending かつ scheduled_at が今から1分以内のものを実行
  const dueLogs = db.prepare(`
    SELECT sr.*, ce.title, ce.type, ce.prompt, ce.runner, ce.runner_path,
           ce.webhook_url, ce.webhook_method, ce.webhook_secret, ce.webhook_body,
           ce.server, ce.require_approval, ce.timezone, ce.client_id
    FROM scheduled_runs sr
    JOIN calendar_events ce ON sr.event_id = ce.id
    WHERE sr.status = 'pending'
      AND sr.scheduled_at >= ? AND sr.scheduled_at < ?
      AND sr.locked_at IS NULL
  `).all(windowStart, windowEnd);

  for (const run of dueLogs) {
    // 承認が必要な場合はスキップ (LINE通知別途)
    if (run.require_approval) {
      db.prepare(`UPDATE scheduled_runs SET status='waiting_approval' WHERE id=?`)
        .run(run.id);
      await notifyApprovalRequired(run);
      continue;
    }
    // 非同期で実行 (awaitしない → ブロックしない)
    executeRun(run).catch(err => {
      console.error(`[scheduler] run ${run.id} error:`, err);
    });
  }
}

function toUtcString(date) {
  return date.toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
}

async function notifyApprovalRequired(run) {
  // LINE通知は後で実装
  console.log(`[scheduler] approval required: ${run.title} (${run.id})`);
}
