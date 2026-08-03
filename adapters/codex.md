# Adapter — OpenAI Codex (agents-bus v2.0)

## Install

```bash
cp -R agent-bus <project>/.agents/skills/agent-bus
# or user-level skills location for Codex
```

## Project wiring

```markdown
## Multi-agent sync — agents-bus v2.0
Follow skill agent-bus. AGENT_ID=codex.
Session: open → pull (my_open_tasks) → wb → post --task-id. No shared-log dumps.
```

## Commands

```bash
export AGENT_ID=codex
node .agents/skills/agent-bus/scripts/agent-bus.mjs pull --agent codex
node .agents/skills/agent-bus/scripts/agent-bus.mjs wb list --assignee codex --open
```
