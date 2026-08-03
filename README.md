# agents-bus v2.1

Token-cheap **multi-agent bus + workboard** for Cursor, Claude Code, Codex, Gemini.

## v2.1 highlights

- **`sync` / `me`** — session starter (unread + my_open_tasks + version check + open excerpt)
- **`nack`** — reject/close `requires_reply` with reason (optional `--task-status`)
- **`--idempotent-key`** — dedupe posts (conflict if same key, different payload; inbox window only)
- **Workboard status noop** — same column does not spam activity
- Keeps v2 workboard + v1 locks / compact / mark / thread

## Quick start

```bash
./install.sh   # or install.ps1
node ~/.cursor/skills/agent-bus/scripts/agent-bus.mjs init
export AGENT_ID=cursor

node …/agent-bus.mjs sync --agent cursor
# crash-safe: sync --no-mark → work → mark

node …/agent-bus.mjs wb list --open
npm run test:v21   # from this repo
```

## Docs

- [SKILL.md](SKILL.md) · [reference.md](reference.md) · [examples.md](examples.md)
- Plan history lives in consuming monorepos (`AGENTS_BUS_V2_*`)

## License

MIT
