import React, { useState, useEffect } from 'react';

const STATUS_COLORS = {
  success: '#16a34a',
  failed: '#dc2626',
  running: '#f59e0b',
  pending: '#6b7280',
  skipped: '#4b5563',
  waiting_approval: '#7c3aed',
};

export default function LogPanel({ api }) {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    fetchLogs();
    const t = setInterval(fetchLogs, 15_000);
    return () => clearInterval(t);
  }, []);

  async function fetchLogs() {
    const res = await fetch(`${api}/api/logs?limit=30`);
    const data = await res.json();
    setLogs(data.logs || []);
    setTotal(data.total || 0);
  }

  const filtered = filter
    ? logs.filter(l => l.event_title?.includes(filter) || l.client_name?.includes(filter))
    : logs;

  return (
    <div style={{ padding: '12px', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
        <span style={{ fontSize: '12px', fontWeight: '600', color: '#888' }}>実行ログ ({total})</span>
        <button onClick={fetchLogs} style={{ fontSize: '11px', color: '#3b82f6', background: 'none', border: 'none', cursor: 'pointer' }}>
          更新
        </button>
      </div>

      <input
        placeholder="フィルタ..."
        value={filter}
        onChange={e => setFilter(e.target.value)}
        style={{
          width: '100%', padding: '6px 8px', background: '#111', border: '1px solid #2a2a2a',
          borderRadius: '5px', color: '#ccc', fontSize: '12px', marginBottom: '8px', outline: 'none',
        }}
      />

      <div style={{ flex: 1, overflow: 'auto' }}>
        {filtered.map(log => (
          <div key={log.id}
            onClick={() => setExpanded(expanded === log.id ? null : log.id)}
            style={{
              padding: '8px', marginBottom: '4px', background: '#111',
              border: '1px solid #222', borderRadius: '6px', cursor: 'pointer',
              borderLeft: `3px solid ${STATUS_COLORS[log.run_status] || '#444'}`,
            }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '12px', color: '#ddd', fontWeight: '500' }}>{log.event_title}</div>
                <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>{log.client_name}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '10px', color: STATUS_COLORS[log.run_status] || '#666', fontWeight: '600' }}>
                  {log.run_status}
                </span>
                {log.duration_ms && (
                  <div style={{ fontSize: '10px', color: '#555' }}>{(log.duration_ms / 1000).toFixed(1)}s</div>
                )}
              </div>
            </div>

            <div style={{ fontSize: '10px', color: '#555', marginTop: '4px' }}>
              {new Date(log.created_at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}
            </div>

            {log.cost_usd && (
              <div style={{ fontSize: '10px', color: '#888', marginTop: '2px' }}>
                ${log.cost_usd.toFixed(4)} | in:{log.token_input} out:{log.token_output}
              </div>
            )}

            {expanded === log.id && (
              <div style={{ marginTop: '8px' }}>
                {log.stdout && (
                  <pre style={{ fontSize: '10px', color: '#aaa', background: '#0d0d0d', padding: '6px', borderRadius: '4px', overflow: 'auto', maxHeight: '150px', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                    {log.stdout.slice(0, 500)}
                    {log.stdout.length > 500 ? '...' : ''}
                  </pre>
                )}
                {log.stderr && (
                  <pre style={{ fontSize: '10px', color: '#f87171', background: '#1a0000', padding: '6px', borderRadius: '4px', overflow: 'auto', maxHeight: '100px', marginTop: '4px', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                    {log.stderr.slice(0, 300)}
                  </pre>
                )}
              </div>
            )}
          </div>
        ))}

        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', color: '#555', fontSize: '12px', marginTop: '40px' }}>
            ログなし
          </div>
        )}
      </div>
    </div>
  );
}
