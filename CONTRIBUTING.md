# Contributing to Agent Calendar

Thank you for your interest in contributing.

## Development Setup

```bash
git clone https://github.com/your-org/agent-calendar.git
cd agent-calendar
./setup.sh
```

Edit `.env`, then start both processes:

```bash
node src/server/index.js   # API server + scheduler (port 4001)
npm run dev                # Astro frontend (port 4000)
```

## Project Structure

- `src/server/engine/` — Core scheduler logic (scheduler, executor, expander, variables)
- `src/server/routes/` — Express REST API handlers
- `src/mcp/index.js` — MCP stdio server
- `src/components/` — React components (FullCalendar UI, modals, log panel)
- `src/server/db/schema.sql` — SQLite schema

## Workflow

1. Fork the repository and create a branch from `main`.
2. Branch names: `feat/<topic>`, `fix/<topic>`, `chore/<topic>`.
3. Keep changes focused. One feature or fix per pull request.
4. Test your change manually against both job types (claude and webhook) before opening a PR.
5. Open a pull request against `main` with a clear description of what changed and why.

## Code Style

- ES modules throughout (`"type": "module"` in `package.json`).
- No build step for the server — plain Node.js.
- Keep the scheduler tick side-effect-free where possible; side effects belong in `executor.js`.
- SQL goes in `schema.sql` or inline prepared statements — no ORM.
- Variable interpolation logic stays in `variables.js`; do not expand variables elsewhere.

## Reporting Issues

Use the GitHub issue templates:

- **Bug report** — include steps to reproduce, expected vs actual behavior, and your Node.js version.
- **Feature request** — describe the use case before proposing an implementation.

## Using Claude Code

This repo includes `CLAUDE.md` with full project context. Run `claude` in the project root and Claude Code will read it automatically.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
