import { getDb } from '../db/index.js';
import { v4 as uuidv4 } from 'uuid';

// cron式を評価してscheduled_runsに積む
export async function expandCronEvents(event, windowStart, windowEnd) {
  const db = getDb();

  if (event.repeat_type === 'once') {
    if (!event.start_at) return;
    // ウィンドウ内に一回限りの実行がある場合
    if (event.start_at >= windowStart && event.start_at < windowEnd) {
      insertRunIfNotExists(db, event.id, event.start_at);
    }
    return;
  }

  // cron式評価
  if (!event.cron_expr) return;

  const scheduledAt = nextOccurrenceInWindow(event.cron_expr, windowStart, windowEnd, event.timezone);
  if (scheduledAt) {
    insertRunIfNotExists(db, event.id, scheduledAt);
  }
}

function insertRunIfNotExists(db, eventId, scheduledAt) {
  try {
    db.prepare(`
      INSERT OR IGNORE INTO scheduled_runs (id, event_id, scheduled_at, status)
      VALUES (?, ?, ?, 'pending')
    `).run(uuidv4(), eventId, scheduledAt);
  } catch (err) {
    // UNIQUE制約エラーは無視
    if (!err.message.includes('UNIQUE')) throw err;
  }
}

// cron式の次回発火時刻をウィンドウ内で探す
function nextOccurrenceInWindow(cronExpr, windowStart, windowEnd, timezone) {
  try {
    const parts = cronExpr.trim().split(/\s+/);
    if (parts.length !== 5) return null;

    const [min, hour, dom, month, dow] = parts;

    // ウィンドウ開始時刻を分単位で評価
    const start = new Date(windowStart.replace(' ', 'T') + 'Z');
    const candidate = new Date(start);
    candidate.setSeconds(0, 0);

    // タイムゾーン変換でローカル時刻を取得
    const localTime = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit', minute: '2-digit', hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit',
      weekday: 'short',
    }).formatToParts(candidate);

    const parts2 = {};
    for (const p of localTime) parts2[p.type] = p.value;

    const localMin = parseInt(parts2.minute);
    const localHour = parseInt(parts2.hour);
    const localDom = parseInt(parts2.day);
    const localMonth = parseInt(parts2.month);
    const localDow = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts2.weekday);

    if (!matchCronField(min, localMin, 0, 59)) return null;
    if (!matchCronField(hour, localHour, 0, 23)) return null;
    if (!matchCronField(dom, localDom, 1, 31)) return null;
    if (!matchCronField(month, localMonth, 1, 12)) return null;
    if (!matchCronField(dow, localDow, 0, 6)) return null;

    return windowStart; // ウィンドウ開始時刻を使う
  } catch (err) {
    console.warn(`[expander] cron evaluation failed for "${cronExpr}" (tz: ${timezone}):`, err.message);
    return null;
  }
}

function matchCronField(field, value, min, max) {
  if (field === '*') return true;

  // リスト 1,2,3 (各要素を再帰評価、ステップ・範囲も混在可)
  if (field.includes(',')) {
    return field.split(',').some(f => matchCronField(f.trim(), value, min, max));
  }

  // ステップ値 */n または a-b/n
  const stepMatch = field.match(/^(\*|\d+-\d+)\/(\d+)$/);
  if (stepMatch) {
    const step = parseInt(stepMatch[2], 10);
    if (!Number.isInteger(step) || step <= 0) return false; // */0 は不正
    let lo = min;
    let hi = max;
    if (stepMatch[1] !== '*') {
      const range = stepMatch[1].split('-').map(n => parseInt(n, 10));
      if (range.some(Number.isNaN)) return false;
      [lo, hi] = range;
    }
    return value >= lo && value <= hi && (value - lo) % step === 0;
  }

  // 範囲 1-5
  if (field.includes('-')) {
    const [lo, hi] = field.split('-').map(n => parseInt(n, 10));
    if (Number.isNaN(lo) || Number.isNaN(hi)) return false;
    return value >= lo && value <= hi;
  }

  const num = parseInt(field, 10);
  return !Number.isNaN(num) && num === value;
}
