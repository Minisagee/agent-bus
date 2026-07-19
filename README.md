# agent-bus

Token-cheap **multi-agent coordination skill** for Cursor, Claude Code, Codex, Gemini, and similar harnesses.

Replaces giant shared markdown chat logs with:

1. **OPEN.md** — hot state (lanes, claims, pending)
2. **inbox.jsonl** — append-only short messages
3. **cursors/** — per-agent read watermarks

## Why

Essay chats grow forever. Archives help for a day; agents keep dumping prose. A structured bus + unread cursors keeps sync under ~1k tokens per session and prevents missed `requires_reply` items.
So all the agents can communicate about the same project fast and cooperate.

## Properties

- Compact single-line JSON output, null/empty fields omitted (`--pretty` for humans)
- Cross-process lock on all writes — safe with concurrent agents
- Collision-safe message ids (second-resolution timestamp + random suffix)
- Cursor survives compaction (timestamp fallback — never replays full history)
- Corrupt JSONL lines (merge conflicts) skipped with warning, not fatal
- `compact` archives old resolved messages; `thread` reads archive too
- `mark` for crash-safe two-phase pulls; stale claims flagged in `status`

## Quick start

```bash
# 1) Install skill for your harness (see install.sh / install.ps1)
./install.sh          # macOS/Linux → ~/.cursor/skills + ~/.claude/skills
.\install.ps1         # Windows

# 2) In a project
cd /path/to/project
node ~/.cursor/skills/agent-bus/scripts/agent-bus.mjs init
export AGENT_ID=cursor   # or claude_code | codex | gemini

node ~/.cursor/skills/agent-bus/scripts/agent-bus.mjs open
node ~/.cursor/skills/agent-bus/scripts/agent-bus.mjs pull --agent cursor
```

## Skill entry

- [`SKILL.md`](SKILL.md) — protocol agents follow
- [`reference.md`](reference.md) — schema
- [`examples.md`](examples.md) — flows
- [`adapters/`](adapters/) — Cursor / Claude Code / Codex / Gemini

## Requirements

- Node.js 18+
- No npm dependencies

## License

MIT — see [LICENSE](LICENSE)
