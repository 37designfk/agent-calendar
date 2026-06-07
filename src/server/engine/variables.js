// プロンプト・Webhook bodyの変数展開
// {{date}} {{week}} {{time}} {{client}} {{title}} 等

const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'];

export function expandVariables(template, context = {}) {
  const now = new Date();
  // イベントに timezone があればそれを使う (デフォルト: Asia/Tokyo)
  const timeZone = context.timezone || 'Asia/Tokyo';
  const formatted = new Intl.DateTimeFormat('ja-JP', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
    weekday: 'long',
  }).formatToParts(now);

  const parts = {};
  for (const p of formatted) parts[p.type] = p.value;

  const weekdayIndex = new Date(now.toLocaleString('en-US', { timeZone })).getDay();

  const vars = {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    date_slash: `${parts.year}/${parts.month}/${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    week: WEEKDAY_JA[weekdayIndex],
    datetime: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    title: context.title || '',
    client_id: context.client_id || '',
    run_id: context.id || '',
    scheduled_at: context.scheduled_at || '',
  };

  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);
}
