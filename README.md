# agents-bus v2.2.0

Token-cheap **multi-agent bus + workboard** for Cursor, Claude Code, Codex, Gemini.

## Highlights

**2.1.0** — `sync`/`me`, `nack`, `--idempotent-key`, status noop, workboard  
**2.1.1** — read-only HTML **viewer** + **MCP** stdio wrapper (same CLI)  
**2.2.0** — **claim-guard** pre-commit hook: one agent cannot commit files another agent claimed; CI on Linux, Windows, macOS

## Quick start

```bash
./install.sh   # or install.ps1
node ~/.cursor/skills/agent-bus/scripts/agent-bus.mjs init
export AGENT_ID=cursor

node …/agent-bus.mjs sync --agent cursor
# crash-safe: sync --no-mark → work → mark

node …/agent-bus.mjs wb list --open
node …/agent-bus.mjs view          # → workboard/viewer.html (file://)
npm test
```

## Claim-guard

Claims used to be advisory: an agent could still commit a file another agent was editing. Now:

```bash
agent-bus guard install                          # once per repo: .git/hooks/pre-commit
AGENT_ID=cursor agent-bus claim --claim src/db/  # cursor takes the folder
AGENT_ID=claude_code git commit -m "..."         # blocked if src/db/... is staged
```

- Path claims (`src/`, `lib/db.mjs`) match by prefix. Lane labels (`billing-refactor`) never block.
- Claims older than 24h are cold and do not block.
- `AGENT_SESSION` tells two windows of the same agent apart.
- Fails open: no bus, no `AGENT_ID` or a broken `claims.json` never stops a commit.
- Existing `pre-commit` hooks are kept; the guard line is appended once.

## Founder viewer

```bash
agent-bus view
# open workboard/viewer.html in a browser
```

Snapshot only. Regenerate after board changes. Not source of truth.

## MCP (optional)

```json
{
  "mcpServers": {
    "agent-bus": {
      "command": "node",
      "args": ["C:/Users/YOU/.cursor/mcp-servers/agent-bus/scripts/mcp-server.mjs"],
      "env": {
        "AGENT_ID": "cursor",
        "AGENT_BUS_DIR": "C:/path/to/repo/docs/agent_sync"
      }
    }
  }
}
```

Install copies the skill into `~/.cursor/mcp-servers/agent-bus` (and skills dirs).  
Tools: `bus_sync`, `bus_post`, `bus_ack`, `bus_nack`, `bus_mark`, claim/release, `bus_status`, `wb_*`, `bus_view`.  
Prefer CLI for batch shell; use MCP when the host only exposes tools.

## Docs

- [SKILL.md](SKILL.md) · [reference.md](reference.md) · [examples.md](examples.md) · [CURRENT_STATE.md](CURRENT_STATE.md)

## License

MIT
