# Current state — agents-bus 2.0.0

**Updated:** 2026-08-03 22:40 UTC+1  
**Repo:** https://github.com/Minisagee/agent-bus

## Shipped

| Area | Notes |
|------|--------|
| Bus v1 reliability | Cross-process lock, compact/thread/mark, tolerant JSONL, compact emit |
| Workboard v2 | `scripts/workboard.mjs` + `agent-bus wb …` |
| Message `task_id` | Optional link; auto-parse from subject/body; `--create-task` |
| `pull` | Adds `my_open_tasks` + workboard summary |
| Init | Scaffolds `workboard/` + config semver 2.0.0 |
| Docs | SKILL / README / reference branded agents-bus v2.0 |

## Not in this package

- Project-specific OPEN content / seeded TASK rows (live in consuming monorepos under `docs/agent_sync/workboard/`)
- Hosted PM product / Postgres / UI

## Install targets

- `~/.claude/skills/agent-bus`
- `~/.cursor/skills/agent-bus`

Use `install.ps1` / `install.sh` after pull.
