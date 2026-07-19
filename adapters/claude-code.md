# Adapter — Claude Code

## Install

```bash
./install.sh
# also copies to ~/.claude/skills/agent-bus
```

Or:

```bash
mkdir -p ~/.claude/skills
cp -R . ~/.claude/skills/agent-bus
```

## Project wiring

In `CLAUDE.md`:

```markdown
## Multi-agent sync
Skill: agent-bus (`~/.claude/skills/agent-bus`).
Session start: `node ~/.claude/skills/agent-bus/scripts/agent-bus.mjs open`
then `pull --agent claude_code`. Do not write long-form status updates
into a shared markdown log — post to the bus instead.
```

## Agent id

Use `claude_code` as `--from` / `--agent`.

## Slash-style habit

Treat `/agent-bus` as: run open → pull → work → post/ack.
