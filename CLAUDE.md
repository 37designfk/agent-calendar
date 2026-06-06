# Agent Calendar

カレンダーUIベースのWebhook/Claude自動実行スケジューラ。

## アーキテクチャ

- フロントエンド: Astro + React + FullCalendar (port 4000)
- バックエンド: Express API (port 4001)
- DB: SQLite (better-sqlite3)
- スケジューラ: node-cron (1分ポーリング)

## 主要ファイル

- `src/server/index.js` — API サーバー起動・スケジューラ起動
- `src/server/engine/scheduler.js` — 1分ごとの tick
- `src/server/engine/executor.js` — claude -p / Webhook 実行
- `src/server/engine/expander.js` — cron式評価 → scheduled_runs 生成
- `src/server/engine/variables.js` — {{date}} {{week}} 等の変数展開
- `src/server/db/schema.sql` — DB スキーマ
- `src/mcp/index.js` — MCP サーバー (stdio)
- `src/components/App.jsx` — カレンダーUI
- `src/components/EventModal.jsx` — イベント作成/編集モーダル
- `src/components/LogPanel.jsx` — 実行ログパネル

## DB 3層構造

1. `calendar_events` — マスター定義 (cron式、プロンプト等)
2. `scheduled_runs` — 実行キュー (UNIQUE(event_id, scheduled_at) で二重実行防止)
3. `execution_logs` — 実行結果 (stdout/stderr/duration/cost)

## 起動

```bash
cp .env.example .env
# .env を編集
npm install
node src/server/index.js &
npm run dev
```

## MCP 登録

```bash
claude mcp add --transport stdio agent-calendar node /path/to/agent-calendar/src/mcp/index.js
```

## デプロイ (Docker)

```bash
docker compose up -d --build
```
