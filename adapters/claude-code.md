# Adapter — Claude Code (agents-bus v2.0)

## Install

```bash
./install.sh
# → ~/.claude/skills/agent-bus (+ ~/.cursor/skills if present)
```

## Project wiring

In `CLAUDE.md`:

```markdown
## Multi-agent sync — agents-bus v2.0
Skill: agent-bus. Session: open → pull --agent claude_code → wb for TASKs.
Do not write long-form status into a shared markdown log — post to the bus.
```

## Agent id

Use `claude_code` for `--agent` / `--from` / `AGENT_ID`.
