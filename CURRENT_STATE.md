# Current state — agents-bus 2.1.0

**Updated:** 2026-08-03 23:20  
**Repo:** https://github.com/Minisagee/agent-bus  
**Tag target:** `v2.1.0`

## Shipped in 2.1.0 (MVP A+B)

| Feature | Notes |
|---------|--------|
| `sync` / `me` / `session` | one-shot session envelope |
| Version drift fields | `cli_version`, `bus_semver`, `version_ok`, warnings; `--strict-version` |
| `nack` | closes requires_reply; optional `--task-status` |
| `--idempotent-key` | max 128; same payload = duplicate; mismatch = conflict; **inbox only** |
| `wb status` noop | zero new activity when column unchanged |
| Tests | `npm run test:v21` → `scripts/test-v21.mjs` |

## Deferred (2.1.1+)

- MCP stdio wrapper  
- Read-only HTML viewer  

## Install

```bash
./install.sh   # or .\install.ps1
```

Targets `~/.claude/skills/agent-bus` and `~/.cursor/skills/agent-bus`.
