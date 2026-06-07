PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- クライアント
CREATE TABLE IF NOT EXISTS clients (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  slug      TEXT NOT NULL UNIQUE,
  color     TEXT NOT NULL DEFAULT '#3b82f6',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- カレンダーイベント (マスター定義)
CREATE TABLE IF NOT EXISTS calendar_events (
  id          TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL REFERENCES clients(id),
  title       TEXT NOT NULL,
  description TEXT,                  -- UI表示用メモ
  type        TEXT NOT NULL CHECK (type IN ('ai', 'webhook')),

  -- AI CLI 設定
  prompt      TEXT,                  -- {{date}} {{week}} 等の変数対応
  runner      TEXT NOT NULL DEFAULT 'claude'
                CHECK (runner IN ('claude','codex','gemini','grok','custom')),
  runner_path TEXT,                  -- custom 時のコマンドパス
  server      TEXT DEFAULT '1',      -- 実行サーバー: 1/2/3/4

  -- webhook 設定
  webhook_url TEXT,
  webhook_method TEXT DEFAULT 'POST',
  webhook_secret TEXT,               -- Authorization: Bearer xxx
  webhook_body TEXT,                 -- JSON テンプレート

  -- スケジュール設定
  cron_expr   TEXT NOT NULL,         -- cron 式 例: "0 9 * * 1-5"
  timezone    TEXT NOT NULL DEFAULT 'Asia/Tokyo',

  -- リピート設定
  repeat_type TEXT NOT NULL DEFAULT 'cron',  -- cron / once
  start_at    TEXT,                  -- once の場合の実行日時

  -- 承認設定
  require_approval INTEGER NOT NULL DEFAULT 0,  -- 1=LINE確認後実行

  -- 状態
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- スケジュール実行キュー
CREATE TABLE IF NOT EXISTS scheduled_runs (
  id          TEXT PRIMARY KEY,
  event_id    TEXT NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  scheduled_at TEXT NOT NULL,        -- UTC ISO8601
  status      TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','running','success','failed','skipped','waiting_approval','cancelled')),
  locked_at   TEXT,                  -- 実行開始時にセット (二重実行防止)
  timeout_seconds INTEGER NOT NULL DEFAULT 300,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(event_id, scheduled_at)
);

-- 実行ログ
CREATE TABLE IF NOT EXISTS execution_logs (
  id          TEXT PRIMARY KEY,
  run_id      TEXT NOT NULL REFERENCES scheduled_runs(id) ON DELETE CASCADE,
  stdout      TEXT,
  stderr      TEXT,
  exit_code   INTEGER,
  duration_ms INTEGER,
  token_input  INTEGER,
  token_output INTEGER,
  cost_usd    REAL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Webhook 受信トリガー
CREATE TABLE IF NOT EXISTS webhook_triggers (
  id          TEXT PRIMARY KEY,
  event_id    TEXT NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  secret      TEXT NOT NULL UNIQUE,  -- /api/trigger/:secret
  description TEXT,
  last_called_at TEXT,
  call_count  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- インデックス
CREATE INDEX IF NOT EXISTS idx_scheduled_runs_status ON scheduled_runs(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_runs_event ON scheduled_runs(event_id);
CREATE INDEX IF NOT EXISTS idx_execution_logs_run ON execution_logs(run_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_client ON calendar_events(client_id);

-- デフォルトクライアント
INSERT OR IGNORE INTO clients (id, name, slug, color)
VALUES
  ('default', 'デフォルト', 'default', '#6b7280'),
  ('personal', 'Personal', 'personal', '#3b82f6');
