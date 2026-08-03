# Current state — agents-bus 2.1.1

**Updated:** 2026-08-03 23:40  
**Repo:** https://github.com/Minisagee/agent-bus  
**Tag target:** `v2.1.1`

## Shipped in 2.1.1

| Feature | Notes |
|---------|--------|
| `view` | Writes `workboard/viewer.html` + `viewer-data.json` (embedded, file:// OK). Read-only; not SoR. |
| MCP stdio | `scripts/mcp-server.mjs` — tools wrap same CLI (bus_*, wb_*, bus_view). Zero deps. |

## Already in 2.1.0

| Feature | Notes |
|---------|--------|
| `sync` / `me` / `session` | one-shot session envelope |
| Version drift fields | `cli_version`, `bus_semver`, `version_ok`; `--strict-version` |
| `nack` | closes requires_reply; optional `--task-status` |
| `--idempotent-key` | max 128; inbox window only |
| `wb status` noop | zero activity when column unchanged |
| Tests | `npm run test:v21` |

## SoR policy

JSONL + OPEN remain source of truth. Viewer regenerates a snapshot; MCP mutates only via CLI.

## Install

```bash
./install.sh   # or .\install.ps1
# optional MCP path: %USERPROFILE%\.cursor\mcp-servers\agent-bus
```
