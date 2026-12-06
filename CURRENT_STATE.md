# Current state — agents-bus 2.2.0

**Updated:** 2026-12-06  
**Repo:** https://github.com/Minisagee/agent-bus  
**Tag target:** `v2.2.0`

## Shipped in 2.2.0

| Feature | Notes |
|---------|--------|
| `guard install` | Appends `scripts/claim-guard.mjs` to `.git/hooks/pre-commit`. Blocks commits that stage files under another agent's warm path claim. Fails open. |
| `AGENT_SESSION` | Optional; stored on claims so two windows of one agent are told apart. |
| Tests + CI | `npm test` runs `test-v21` + `test-claim-guard` (unit + real git e2e). GitHub Actions: Linux/Windows/macOS × Node 18/22. |

## Already in 2.1.1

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
