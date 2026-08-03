# agents-bus v2.0

Token-cheap **multi-agent bus + workboard** for Cursor, Claude Code, Codex, Gemini, and similar harnesses.

Replaces giant shared markdown chat logs with:

1. **OPEN.md** — hot state (lanes, claims, pending, TASK pointers)
2. **inbox.jsonl** — append-only short messages (`task_id` optional)
3. **cursors/** — per-agent read watermarks (survive `compact`)
4. **claims.json** — file edit locks
5. **workboard/** — TASK source of truth (status, evidence, relations, activity)

## Why

Essay chats grow forever. A structured bus + unread cursors keeps multi-agent sync cheap.  
**v2** adds a workboard so product/business work has stable ids and columns—without installing Linear/Kaneo.

## Properties

- Compact single-line JSON output (`--pretty` for humans)
- Cross-process lock on writes — safe with concurrent agents
- Collision-safe message ids (timestamp + random suffix)
- Cursor survives compaction (timestamp fallback)
- Corrupt JSONL lines skipped with warning (not fatal)
- `compact` archives old resolved messages; `thread` reads archive too
- `mark` for crash-safe two-phase pulls; stale claims flagged in `status`
- **Workboard** CLI (`wb`) + `--task-id` / `--create-task` on post

## Quick start

```bash
# 1) Install skill for your harness
./install.sh          # macOS/Linux → ~/.cursor/skills + ~/.claude/skills
.\install.ps1         # Windows

# 2) In a project
cd /path/to/project
node ~/.cursor/skills/agent-bus/scripts/agent-bus.mjs init
# or legacy monorepo path:
# node … init --dir docs/agent_sync

export AGENT_ID=cursor   # pwsh: $env:AGENT_ID='cursor'

node …/agent-bus.mjs open
node …/agent-bus.mjs pull --agent cursor
node …/agent-bus.mjs wb list --open
```

## Workboard quick examples

```bash
node scripts/agent-bus.mjs wb create --project ops-meta --title "Ship docs" --assignee cursor
node scripts/agent-bus.mjs wb status TASK-ops-meta-1 in_progress
node scripts/agent-bus.mjs wb evidence TASK-ops-meta-1 path/to/proof.md
node scripts/agent-bus.mjs post --from cursor --to all --kind fyi \
  --task-id TASK-ops-meta-1 --subject "shipped" --body "See evidence."
```

## Skill entry

- [SKILL.md](SKILL.md) — protocol agents follow
- [reference.md](reference.md) — message + workboard schema
- [examples.md](examples.md) — flows
- [adapters/](adapters/) — Cursor / Claude Code / Codex / Gemini
- [scripts/agent-bus.mjs](scripts/agent-bus.mjs) · [scripts/workboard.mjs](scripts/workboard.mjs)

## Requirements

- Node.js 18+
- No npm dependencies

## Version

**2.0.0** — workboard, `task_id` on messages, `live_proof` evidence gate, keeps v1 lock/compact/mark.

## License

MIT — see [LICENSE](LICENSE)
