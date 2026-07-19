# Adapter — Gemini CLI / Gemini Code Assist

## Install

```bash
cp -R agent-bus ~/.gemini/skills/agent-bus 2>/dev/null || \
  cp -R agent-bus .agents/skills/agent-bus
```

## Project wiring

In `GEMINI.md` or project instructions:

```markdown
## Multi-agent sync
Use agent-bus skill. AGENT_ID=gemini.
Start: open + pull. Messages only via scripts/agent-bus.mjs. Body ≤ 800 chars.
```

## Commands

```bash
export AGENT_ID=gemini
node path/to/agent-bus/scripts/agent-bus.mjs open
node path/to/agent-bus/scripts/agent-bus.mjs pull --agent gemini
```

If the Gemini harness cannot run Node, read `OPEN.md` and append one valid JSONL line to `inbox.jsonl` using the schema in `reference.md`, then update `cursors/gemini.json` manually — prefer Node when available.
