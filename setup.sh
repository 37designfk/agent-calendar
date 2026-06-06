#!/usr/bin/env bash
set -euo pipefail

# Agent Calendar — First-time setup
# Usage: ./setup.sh

echo "=== Agent Calendar Setup ==="

# Check prerequisites
command -v node >/dev/null 2>&1 || { echo "Error: Node.js is required. Install from https://nodejs.org/"; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "Error: npm is required."; exit 1; }

NODE_MAJOR=$(node --version | sed 's/v//' | cut -d. -f1)
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20 or higher is required (found $(node --version))."
  exit 1
fi

# Environment
if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    cp .env.example .env
    echo "Created .env from .env.example — edit it with your values before starting."
  else
    cat > .env << 'EOF'
PORT=4000
API_PORT=4001
DB_PATH=./data/agent-calendar.db
ALLOWED_ORIGIN=http://localhost:4000
CLAUDE_PATH_1=claude
CLAUDE_PATH_2=claude
CLAUDE_PATH_3=claude
CLAUDE_PATH_4=claude
LINE_NOTIFY_TOKEN=
EOF
    echo "Created .env with defaults — edit it with your values before starting."
  fi
else
  echo ".env already exists, skipping."
fi

# Data and log directories
echo "Creating data/ and logs/ directories..."
mkdir -p data logs

# Dependencies
echo "Installing dependencies..."
npm install --legacy-peer-deps

echo ""
echo "=== Setup complete! ==="
echo ""
echo "Next steps:"
echo "  1. Edit .env with your configuration (API keys, ports, etc.)"
echo "  2. Run the API server:   node src/server/index.js"
echo "  3. Run the frontend:     npm run dev"
echo "  4. Open:                 http://localhost:4000"
echo ""
echo "To register the MCP server with Claude Code:"
echo "  claude mcp add --transport stdio agent-calendar node $(pwd)/src/mcp/index.js"
echo ""
echo "To deploy with Docker:"
echo "  docker compose up -d --build"
echo ""
echo "Using Claude Code? CLAUDE.md has all the context."
