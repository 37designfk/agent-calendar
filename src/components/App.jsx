import React, { useState, useEffect, useCallback, useRef } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import EventModal from './EventModal.jsx';
import LogPanel from './LogPanel.jsx';

const API = import.meta.env.PUBLIC_API_URL || 'http://localhost:4001';

const styles = `
  #app {
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
  }
  .header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    background: #1a1a1a;
    border-bottom: 1px solid #2a2a2a;
    flex-shrink: 0;
  }
  .header h1 {
    font-size: 16px;
    font-weight: 600;
    color: #e5e5e5;
    letter-spacing: 0.05em;
  }
  .header .badge {
    font-size: 11px;
    background: #2a2a2a;
    color: #888;
    padding: 2px 8px;
    border-radius: 10px;
  }
  .client-tabs {
    display: flex;
    gap: 6px;
    flex: 1;
    overflow-x: auto;
  }
  .client-tab {
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: transparent;
    color: #888;
    cursor: pointer;
    font-size: 12px;
    white-space: nowrap;
    transition: all 0.15s;
  }
  .client-tab:hover { background: #222; color: #ccc; }
  .client-tab.active { background: #2a2a2a; color: #fff; border-color: #3a3a3a; }
  .add-btn {
    padding: 6px 12px;
    background: #3b82f6;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    transition: background 0.15s;
  }
  .add-btn:hover { background: #2563eb; }
  .main {
    display: flex;
    flex: 1;
    overflow: hidden;
  }
  .calendar-area {
    flex: 1;
    padding: 12px;
    overflow: hidden;
  }
  .log-area {
    width: 320px;
    border-left: 1px solid #2a2a2a;
    overflow-y: auto;
    flex-shrink: 0;
  }
  /* FullCalendar dark theme */
  .fc {
    height: 100%;
    font-size: 13px;
  }
  .fc .fc-toolbar-title { color: #e5e5e5; font-size: 16px; }
  .fc .fc-button { background: #2a2a2a; border-color: #3a3a3a; color: #ccc; }
  .fc .fc-button:hover { background: #3a3a3a; }
  .fc .fc-button-primary:not(:disabled).fc-button-active { background: #3b82f6; border-color: #3b82f6; }
  .fc .fc-col-header-cell { background: #1a1a1a; }
  .fc .fc-col-header-cell-cushion { color: #888; }
  .fc .fc-daygrid-day { background: #111; }
  .fc .fc-daygrid-day:hover { background: #1a1a1a; }
  .fc .fc-daygrid-day-number { color: #888; }
  .fc td, .fc th { border-color: #222 !important; }
  .fc .fc-daygrid-event { border-radius: 4px; padding: 1px 4px; font-size: 11px; }
  .fc .fc-list-event-title { color: #e5e5e5; }
  .fc .fc-list-day-cushion { background: #1a1a1a; }
  .fc .fc-scrollgrid { border-color: #2a2a2a; }
`;

export default function App() {
  const [clients, setClients] = useState([]);
  const [activeClient, setActiveClient] = useState('all');
  const [events, setEvents] = useState([]);
  const [modal, setModal] = useState(null); // null | { mode: 'create' | 'edit', event? }
  const [showLogs, setShowLogs] = useState(true);
  const calRef = useRef(null);

  useEffect(() => {
    fetchClients();
    fetchEvents();
    // 1分ごとに自動更新
    const t = setInterval(fetchEvents, 60_000);
    return () => clearInterval(t);
  }, [activeClient]);

  async function fetchClients() {
    const res = await fetch(`${API}/api/clients`);
    const data = await res.json();
    setClients(data);
  }

  async function fetchEvents() {
    const qs = activeClient !== 'all' ? `?client_id=${activeClient}` : '';
    const res = await fetch(`${API}/api/events${qs}`);
    const data = await res.json();

    // cron式から表示用の繰り返しイベントを生成
    const displayEvents = data.flatMap(e => cronToDisplayEvents(e));
    setEvents(displayEvents);
  }

  function cronToDisplayEvents(event) {
    // リストビュー用に次の7日分の発火時刻を生成
    const results = [];
    const now = new Date();

    if (!event.extendedProps?.cron_expr) {
      return [{
        ...event,
        start: now,
        allDay: false,
      }];
    }

    // 今週の発火時刻を計算してカレンダーに表示
    for (let i = 0; i < 7; i++) {
      const day = new Date(now);
      day.setDate(day.getDate() + i);

      const occurrences = getCronOccurrencesForDay(event.extendedProps.cron_expr, day);
      for (const occ of occurrences) {
        results.push({
          ...event,
          id: `${event.id}_${occ.toISOString()}`,
          start: occ,
          allDay: false,
          backgroundColor: event.extendedProps?.enabled === false ? '#444' : event.backgroundColor,
        });
      }
    }

    return results.length ? results : [{ ...event, start: now, allDay: false }];
  }

  function getCronOccurrencesForDay(cronExpr, day) {
    const parts = cronExpr.trim().split(/\s+/);
    if (parts.length !== 5) return [];
    const [minField, hourField, , , dowField] = parts;

    const dayOfWeek = day.getDay();
    if (!matchField(dowField, dayOfWeek, 0, 6)) return [];

    const occurrences = [];
    const hours = expandField(hourField, 0, 23);
    const mins = expandField(minField, 0, 59);

    for (const h of hours) {
      for (const m of mins) {
        const d = new Date(day);
        d.setHours(h, m, 0, 0);
        occurrences.push(d);
      }
    }
    return occurrences;
  }

  function matchField(field, value, min, max) {
    return expandField(field, min, max).includes(value);
  }

  function expandField(field, min, max) {
    if (field === '*') {
      const vals = [];
      for (let i = min; i <= max; i++) vals.push(i);
      return vals;
    }
    if (field.includes(',')) {
      return field.split(',').flatMap(f => expandField(f.trim(), min, max));
    }
    if (field.startsWith('*/')) {
      const step = parseInt(field.slice(2));
      const vals = [];
      for (let i = min; i <= max; i += step) vals.push(i);
      return vals;
    }
    if (field.includes('-')) {
      const [lo, hi] = field.split('-').map(Number);
      const vals = [];
      for (let i = lo; i <= hi; i++) vals.push(i);
      return vals;
    }
    return [parseInt(field)];
  }

  function handleEventClick(info) {
    const rawId = info.event.id.split('_')[0];
    const rawEvent = events.find(e => e.id === rawId || e.id.startsWith(rawId));
    if (rawEvent) {
      setModal({ mode: 'edit', event: rawEvent.extendedProps, id: rawId, title: rawEvent.title });
    }
  }

  async function handleSave(data) {
    const method = modal.mode === 'create' ? 'POST' : 'PATCH';
    const url = modal.mode === 'create' ? `${API}/api/events` : `${API}/api/events/${modal.id}`;

    await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    setModal(null);
    fetchEvents();
  }

  async function handleDelete(id) {
    if (!confirm('このイベントを削除しますか？')) return;
    await fetch(`${API}/api/events/${id}`, { method: 'DELETE' });
    setModal(null);
    fetchEvents();
  }

  async function handleRunNow(id) {
    await fetch(`${API}/api/events/${id}/run`, { method: 'POST' });
    fetchEvents();
  }

  return (
    <div id="app">
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <div className="header">
        <h1>Agent Calendar</h1>
        <span className="badge">scheduler</span>
        <div className="client-tabs">
          <button
            className={`client-tab ${activeClient === 'all' ? 'active' : ''}`}
            onClick={() => setActiveClient('all')}
          >
            すべて
          </button>
          {clients.map(c => (
            <button
              key={c.id}
              className={`client-tab ${activeClient === c.id ? 'active' : ''}`}
              onClick={() => setActiveClient(c.id)}
              style={{ borderLeft: `3px solid ${c.color}` }}
            >
              {c.name}
            </button>
          ))}
        </div>
        <button className="add-btn" onClick={() => setModal({ mode: 'create' })}>
          + 新規イベント
        </button>
        <button
          className="add-btn"
          style={{ background: showLogs ? '#2a2a2a' : '#3b82f6' }}
          onClick={() => setShowLogs(!showLogs)}
        >
          ログ
        </button>
      </div>

      <div className="main">
        <div className="calendar-area">
          <FullCalendar
            ref={calRef}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            initialView="timeGridWeek"
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
            }}
            locale="ja"
            firstDay={1}
            events={events}
            eventClick={handleEventClick}
            editable={false}
            height="100%"
            slotMinTime="06:00:00"
            slotMaxTime="24:00:00"
            nowIndicator={true}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          />
        </div>

        {showLogs && (
          <div className="log-area">
            <LogPanel api={API} />
          </div>
        )}
      </div>

      {modal && (
        <EventModal
          mode={modal.mode}
          eventId={modal.id}
          initial={modal.event ? { ...modal.event, title: modal.title } : null}
          clients={clients}
          onSave={handleSave}
          onDelete={handleDelete}
          onRunNow={handleRunNow}
          onClose={() => setModal(null)}
          api={API}
        />
      )}
    </div>
  );
}
