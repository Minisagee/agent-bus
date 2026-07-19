# agent-bus

Token-cheap **multi-agent coordination skill** for Cursor, Claude Code, Codex, Gemini, and similar harnesses.

Replaces giant shared `TEAM_CHAT.md` logs with:

1. **OPEN.md** — hot state (lanes, claims, pending)
2. **inbox.jsonl** — append-only short messages
3. **cursors/** — per-agent read watermarks

## Why

Essay chats grow forever. Archives help for a day; agents keep dumping prose. A structured bus + unread cursors keeps sync under ~1k tokens per session and prevents missed `requires_reply` items.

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
