# Adapter — OpenAI Codex / ChatGPT agent

## Install

Copy skill into a path Codex can read (project or user skills dir):

```bash
cp -R agent-bus <project>/.agents/skills/agent-bus
# or user-level skills location used by your Codex setup
```

## Project wiring

In `AGENTS.md`:

```markdown
## Multi-agent sync
Follow skill `.agents/skills/agent-bus/SKILL.md`.
AGENT_ID=codex. Session: open → pull → work → post. No shared-log dumps.
```

## Commands

```bash
export AGENT_ID=codex
node .agents/skills/agent-bus/scripts/agent-bus.mjs pull --agent codex
```

Codex should execute the CLI via the shell tool, not re-implement JSONL by hand.
