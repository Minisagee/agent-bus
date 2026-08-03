# Adapter — Gemini (agents-bus v2.0)

## Install

```bash
cp -R agent-bus ~/.gemini/skills/agent-bus 2>/dev/null || \
  cp -R agent-bus .agents/skills/agent-bus
```

## Project wiring

```markdown
## Multi-agent sync — agents-bus v2.0
Use agent-bus skill. AGENT_ID=gemini.
Start: open + pull. Prefer wb for TASKs. Body ≤ 800 chars.
```

## Commands

```bash
export AGENT_ID=gemini
node path/to/agent-bus/scripts/agent-bus.mjs open
node path/to/agent-bus/scripts/agent-bus.mjs pull --agent gemini
node path/to/agent-bus/scripts/agent-bus.mjs wb list --open
```

If Gemini cannot run Node, fall back to OPEN.md + one valid inbox JSONL line (see reference.md) — prefer Node when available.
