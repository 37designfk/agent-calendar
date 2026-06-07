import React, { useState } from 'react';

const CRON_PRESETS = [
  { label: '毎日 9:00',        value: '0 9 * * *' },
  { label: '平日 9:00',        value: '0 9 * * 1-5' },
  { label: '毎週月曜 9:00',    value: '0 9 * * 1' },
  { label: '毎日 8:00',        value: '0 8 * * *' },
  { label: '毎時 0分',         value: '0 * * * *' },
  { label: '毎日 21:00',       value: '0 21 * * *' },
  { label: 'カスタム...',      value: 'custom' },
];

const SERVERS = ['1', '2', '3', '4'];

const AI_RUNNERS = [
  { value: 'claude',  label: 'Claude',      color: '#f97316', hint: 'claude -p "..."' },
  { value: 'codex',   label: 'Codex',       color: '#10b981', hint: 'codex --quiet "..."' },
  { value: 'gemini',  label: 'Gemini',      color: '#3b82f6', hint: 'gemini -p "..."' },
  { value: 'grok',    label: 'Grok',        color: '#8b5cf6', hint: 'grok --prompt "..."' },
  { value: 'custom',  label: 'Custom CLI',  color: '#6b7280', hint: 'custom command' },
];

const modalStyle = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  zIndex: 1000,
};
const panelStyle = {
  background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '10px',
  padding: '20px', width: '520px', maxHeight: '90vh', overflowY: 'auto',
  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
};
const labelStyle = { fontSize: '12px', color: '#888', marginBottom: '4px', display: 'block' };
const inputStyle = {
  width: '100%', padding: '8px 10px', background: '#111', border: '1px solid #333',
  borderRadius: '6px', color: '#e5e5e5', fontSize: '13px', outline: 'none',
};
const textareaStyle = { ...inputStyle, resize: 'vertical', minHeight: '80px', fontFamily: 'monospace' };
const rowStyle = { marginBottom: '14px' };

export default function EventModal({ mode, eventId, initial, clients, onSave, onDelete, onRunNow, onClose, api }) {
  const defaultClient = clients[0]?.id || 'default';

  const [form, setForm] = useState({
    title: initial?.title || '',
    type: initial?.type || 'ai',
    client_id: initial?.client_id || defaultClient,
    prompt: initial?.prompt || '',
    runner: initial?.runner || 'claude',
    runner_path: initial?.runner_path || '',
    server: initial?.server || '1',
    webhook_url: initial?.webhook_url || '',
    webhook_method: initial?.webhook_method || 'POST',
    webhook_secret: initial?.webhook_secret || '',
    webhook_body: initial?.webhook_body || '{\n  "message": "{{title}} - {{date}}"\n}',
    cron_expr: initial?.cron_expr || '0 9 * * 1-5',
    timezone: initial?.timezone || 'Asia/Tokyo',
    require_approval: initial?.require_approval || false,
    enabled: initial?.enabled !== false,
  });

  const [cronPreset, setCronPreset] = useState(
    CRON_PRESETS.find(p => p.value === (initial?.cron_expr || '0 9 * * 1-5'))?.value || 'custom'
  );
  const [loading, setLoading] = useState(false);
  const [previewPrompt, setPreviewPrompt] = useState('');

  function set(key, value) {
    setForm(f => ({ ...f, [key]: value }));
  }

  async function handlePreview() {
    const vars = {
      date: new Date().toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' }),
      week: ['日','月','火','水','木','金','土'][new Date().getDay()],
      time: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' }),
      title: form.title,
    };
    const expanded = form.prompt.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] || `{{${k}}}`);
    setPreviewPrompt(expanded);
  }

  async function handleSave() {
    if (!form.title) return alert('タイトルを入力してください');
    setLoading(true);
    try {
      await onSave(form);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={modalStyle} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={panelStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ fontSize: '15px', fontWeight: '600', color: '#e5e5e5' }}>
            {mode === 'create' ? '新規イベント' : 'イベント編集'}
          </h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '18px' }}>
            &times;
          </button>
        </div>

        <div style={rowStyle}>
          <label style={labelStyle}>タイトル *</label>
          <input style={inputStyle} value={form.title} onChange={e => set('title', e.target.value)} placeholder="例: 毎朝AIニュース収集" />
        </div>

        <div style={{ display: 'flex', gap: '10px', ...rowStyle }}>
          <div style={{ flex: 1 }}>
            <label style={labelStyle}>種別 *</label>
            <select style={inputStyle} value={form.type} onChange={e => set('type', e.target.value)}>
              <option value="ai">AI CLI</option>
              <option value="webhook">Webhook URL</option>
            </select>
          </div>
          <div style={{ flex: 1 }}>
            <label style={labelStyle}>クライアント</label>
            <select style={inputStyle} value={form.client_id} onChange={e => set('client_id', e.target.value)}>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        {form.type === 'ai' && (
          <>
            <div style={rowStyle}>
              <label style={labelStyle}>AI エンジン</label>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {AI_RUNNERS.map(r => (
                  <button type="button" key={r.value} onClick={() => set('runner', r.value)}
                    title={r.hint}
                    style={{
                      padding: '5px 12px', borderRadius: '6px', border: '1px solid #333',
                      background: form.runner === r.value ? r.color : '#1a1a1a',
                      color: form.runner === r.value ? '#fff' : '#888',
                      cursor: 'pointer', fontSize: '12px', fontWeight: '500',
                      transition: 'all 0.15s',
                    }}>
                    {r.label}
                  </button>
                ))}
              </div>
              {form.runner === 'custom' && (
                <input style={{ ...inputStyle, marginTop: '8px' }}
                  value={form.runner_path}
                  onChange={e => set('runner_path', e.target.value)}
                  placeholder="/usr/local/bin/my-ai-cli" />
              )}
              <p style={{ fontSize: '11px', color: '#555', marginTop: '4px' }}>
                {AI_RUNNERS.find(r => r.value === form.runner)?.hint}
              </p>
            </div>
            <div style={rowStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label style={labelStyle}>プロンプト</label>
                <button type="button" onClick={handlePreview} style={{ fontSize: '11px', color: '#3b82f6', background: 'none', border: 'none', cursor: 'pointer' }}>
                  プレビュー
                </button>
              </div>
              <textarea style={textareaStyle} value={form.prompt} onChange={e => set('prompt', e.target.value)}
                placeholder="{{date}} {{week}} {{time}} {{title}} が使えます" />
              {previewPrompt && (
                <pre style={{ marginTop: '6px', padding: '8px', background: '#0d0d0d', border: '1px solid #222', borderRadius: '4px', fontSize: '11px', color: '#aaa', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                  {previewPrompt}
                </pre>
              )}
            </div>
            <div style={rowStyle}>
              <label style={labelStyle}>実行サーバー</label>
              <div style={{ display: 'flex', gap: '6px' }}>
                {SERVERS.map(s => (
                  <button type="button" key={s} onClick={() => set('server', s)}
                    style={{ padding: '6px 14px', background: form.server === s ? '#3b82f6' : '#222', border: '1px solid #333', borderRadius: '6px', color: form.server === s ? '#fff' : '#888', cursor: 'pointer', fontSize: '12px' }}>
                    {s}号機
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {form.type === 'webhook' && (
          <>
            <div style={rowStyle}>
              <label style={labelStyle}>Webhook URL</label>
              <input style={inputStyle} value={form.webhook_url} onChange={e => set('webhook_url', e.target.value)}
                placeholder="https://example.com/webhook" />
            </div>
            <div style={{ display: 'flex', gap: '10px', ...rowStyle }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle}>メソッド</label>
                <select style={inputStyle} value={form.webhook_method} onChange={e => set('webhook_method', e.target.value)}>
                  <option>POST</option><option>GET</option><option>PUT</option>
                </select>
              </div>
              <div style={{ flex: 2 }}>
                <label style={labelStyle}>Bearer Token (省略可)</label>
                <input style={inputStyle} value={form.webhook_secret} onChange={e => set('webhook_secret', e.target.value)}
                  type="password" placeholder="secret" />
              </div>
            </div>
            <div style={rowStyle}>
              <label style={labelStyle}>Body (JSON)</label>
              <textarea style={textareaStyle} value={form.webhook_body} onChange={e => set('webhook_body', e.target.value)} />
            </div>
          </>
        )}

        <div style={rowStyle}>
          <label style={labelStyle}>スケジュール (cron式)</label>
          <select style={{ ...inputStyle, marginBottom: '6px' }} value={cronPreset}
            onChange={e => {
              setCronPreset(e.target.value);
              if (e.target.value !== 'custom') set('cron_expr', e.target.value);
            }}>
            {CRON_PRESETS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          <input style={inputStyle} value={form.cron_expr} onChange={e => set('cron_expr', e.target.value)}
            placeholder="0 9 * * 1-5" />
          <p style={{ fontSize: '11px', color: '#666', marginTop: '4px' }}>
            形式: 分 時 日 月 曜日 — 例: 0 9 * * 1-5 = 平日 9:00
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', ...rowStyle }}>
          <label style={{ ...labelStyle, margin: 0 }}>
            <input type="checkbox" checked={form.enabled} onChange={e => set('enabled', e.target.checked)} style={{ marginRight: '6px' }} />
            有効
          </label>
          <label style={{ ...labelStyle, margin: 0 }}>
            <input type="checkbox" checked={form.require_approval} onChange={e => set('require_approval', e.target.checked)} style={{ marginRight: '6px' }} />
            実行前にLINE確認
          </label>
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '20px' }}>
          <button type="button" onClick={handleSave} disabled={loading}
            style={{ flex: 1, padding: '8px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: '500' }}>
            {loading ? '保存中...' : (mode === 'create' ? '作成' : '保存')}
          </button>

          {mode === 'edit' && (
            <>
              <button type="button" onClick={() => onRunNow(eventId)}
                style={{ padding: '8px 12px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}>
                今すぐ実行
              </button>
              <button type="button" onClick={() => onDelete(eventId)}
                style={{ padding: '8px 12px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}>
                削除
              </button>
            </>
          )}
          <button type="button" onClick={onClose}
            style={{ padding: '8px 12px', background: '#2a2a2a', color: '#888', border: '1px solid #3a3a3a', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}>
            キャンセル
          </button>
        </div>
      </div>
    </div>
  );
}
