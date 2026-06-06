# Agent Calendar

Calendar-based automation scheduler. Schedule AI CLI prompts and webhooks visually with a FullCalendar UI, executed by node-cron. Supports Claude, Codex, Gemini, Grok, and custom CLIs.

![Agent Calendar](docs/screenshot.png)

## Features

- FullCalendar week/month/list view with dark theme
- Multi-AI CLI support: Claude, Codex, Gemini, Grok, and custom CLIs
- Schedule AI prompts using cron expressions
- Schedule webhook calls (POST/GET/PUT) with Bearer auth support
- Variable interpolation in prompts: `{{date}}`, `{{week}}`, `{{time}}`, `{{title}}`
- Prompt preview before saving
- Multi-server execution (servers 1-4 for distributed workloads)
- Client/project-based calendar separation with color coding
- Execution log panel with stdout, stderr, duration, and cost tracking
- LINE Notify integration for success/failure alerts
- MCP server with 9 tools — manage schedules via Claude Code conversation
- Double-execution prevention with SQLite row-level locking
- 3-layer SQLite schema: `calendar_events` -> `scheduled_runs` -> `execution_logs`

## Prerequisites

- Node.js 20+
- `claude` CLI installed and authenticated (for `claude -p` job types)

## Quick Start

```bash
git clone https://github.com/your-org/agent-calendar.git
cd agent-calendar
./setup.sh
```

Then edit `.env` with your configuration, and start the servers:

```bash
# Terminal 1 — API server + scheduler
node src/server/index.js

# Terminal 2 — Astro frontend
npm run dev
```

Open http://localhost:4000

## Configuration

Copy `.env.example` to `.env` and set the following variables:

| Variable | Required | Description |
|----------|----------|-------------|
| `PORT` | No | Astro frontend port (default: 4000) |
| `API_PORT` | No | Express API port (default: 4001) |
| `DB_PATH` | No | SQLite file path (default: `./data/agent-calendar.db`) |
| `ALLOWED_ORIGIN` | No | CORS origin for API (default: `http://localhost:4000`) |
| `CLAUDE_PATH_1` | No | Path to `claude` binary for server 1 (default: `claude`) |
| `CLAUDE_PATH_2` | No | Path to `claude` binary for server 2 |
| `CLAUDE_PATH_3` | No | Path to `claude` binary for server 3 |
| `CLAUDE_PATH_4` | No | Path to `claude` binary for server 4 |
| `LINE_NOTIFY_TOKEN` | No | LINE Notify token for success/failure alerts |

## Usage

### Creating a Schedule

1. Click any date/time slot on the calendar to open the event modal.
2. Choose a job type: **Claude** (runs `claude -p`) or **Webhook** (calls an HTTP endpoint).
3. Enter a cron expression (e.g. `0 9 * * 1-5` for weekdays at 9 AM).
4. For Claude jobs, write a prompt using available variables.
5. Click Save. The event appears on the calendar and the scheduler picks it up within the next minute.

### Variable Interpolation

Use `{{variable}}` syntax in prompts and webhook bodies:

| Variable | Example output |
|----------|----------------|
| `{{date}}` | `2024-06-10` |
| `{{date_slash}}` | `2024/06/10` |
| `{{time}}` | `09:00` |
| `{{datetime}}` | `2024-06-10 09:00` |
| `{{week}}` | `Monday` |
| `{{year}}` / `{{month}}` / `{{day}}` | `2024` / `06` / `10` |
| `{{title}}` | Event title |
| `{{client_id}}` | Client/project identifier |

### Multi-Server Execution

Assign a server number (1-4) to each Claude event. Each server maps to a `CLAUDE_PATH_N` environment variable, allowing you to distribute jobs across multiple machines or Claude installations.

## MCP Setup

Register the MCP server so Claude Code can manage schedules via conversation:

```bash
claude mcp add --transport stdio agent-calendar node /path/to/agent-calendar/src/mcp/index.js
```

If the API server is running on a non-default port, set `AGENT_CALENDAR_API`:

```bash
AGENT_CALENDAR_API=http://localhost:4001 node src/mcp/index.js
```

Available MCP tools:

| Tool | Description |
|------|-------------|
| `list_events` | List scheduled events, optionally filtered by client |
| `create_event` | Create a new schedule |
| `update_event` | Update an existing event |
| `delete_event` | Delete an event |
| `toggle_event` | Enable or disable an event |
| `list_logs` | Retrieve execution logs |
| `run_now` | Trigger an event immediately |
| `list_clients` | List clients/projects |
| `create_client` | Create a new client/project |

Example usage in Claude Code:

```
Schedule a daily summary prompt at 8 AM on weekdays for the "acme" client.
```

## Docker Deploy

```bash
cp .env.example .env
# Edit .env as needed
docker compose up -d --build
```

The container runs both the Astro frontend (port 4000) and the Express API (port 4001). Data is persisted in the `./data/` directory via a volume mount.

To use a custom data directory, update `docker-compose.yml`:

```yaml
volumes:
  - /your/data/path:/data
```

## Architecture

```
src/
  server/
    index.js          Express API server + scheduler bootstrap
    engine/
      scheduler.js    1-minute polling tick (node-cron)
      executor.js     claude -p / webhook execution with locking
      expander.js     Cron expression -> scheduled_runs generation
      variables.js    {{variable}} interpolation
    db/
      schema.sql      3-layer SQLite schema
    routes/           REST API route handlers
    notifications/    LINE Notify integration
  mcp/
    index.js          MCP stdio server (9 tools)
  components/
    App.jsx           FullCalendar UI
    EventModal.jsx    Event create/edit modal
    LogPanel.jsx      Execution log panel
  pages/              Astro pages
```

The frontend (port 4000) communicates with the Express API (port 4001). The scheduler runs inside the API process, polling every minute. SQLite row-level locking (`locked_at`) prevents duplicate execution when multiple processes or servers share the same database.

## Using with Claude Code

This project includes a `CLAUDE.md` that gives Claude Code full context, and an MCP server for managing schedules conversationally.

```bash
# Start Claude Code — reads CLAUDE.md automatically
claude

# Or register the MCP server first for schedule management via conversation
claude mcp add --transport stdio agent-calendar node /path/to/agent-calendar/src/mcp/index.js
claude
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE)
