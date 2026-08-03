#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
install_to() {
  local dest="$1"
  mkdir -p "$(dirname "$dest")"
  rm -rf "$dest"
  mkdir -p "$dest"
  # copy skill files (no .git)
  for item in SKILL.md README.md LICENSE reference.md examples.md CURRENT_STATE.md package.json adapters templates scripts; do
    if [[ -e "$ROOT/$item" ]]; then
      cp -R "$ROOT/$item" "$dest/"
    fi
  done
  chmod +x "$dest/scripts/agent-bus.mjs" 2>/dev/null || true
  chmod +x "$dest/scripts/mcp-server.mjs" 2>/dev/null || true
  echo "Installed → $dest"
}

install_to "${HOME}/.cursor/skills/agent-bus"
install_to "${HOME}/.claude/skills/agent-bus"
install_to "${HOME}/.cursor/mcp-servers/agent-bus"

# optional codex/gemini project-agnostic homes
if [[ -d "${HOME}/.codex" ]]; then
  install_to "${HOME}/.codex/skills/agent-bus"
fi
if [[ -d "${HOME}/.gemini" ]]; then
  install_to "${HOME}/.gemini/skills/agent-bus"
fi

echo "Done. CLI: node ~/.cursor/skills/agent-bus/scripts/agent-bus.mjs help"
echo "MCP:  node ~/.cursor/mcp-servers/agent-bus/scripts/mcp-server.mjs"
