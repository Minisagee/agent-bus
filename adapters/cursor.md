# Adapter — Cursor (agents-bus v2.0)

## Install

```powershell
.\install.ps1
# → %USERPROFILE%\.cursor\skills\agent-bus (+ .claude\skills if present)
```

## Project wiring

```markdown
## Multi-agent sync — agents-bus v2.0
Use skill `agent-bus`. Session: open → pull --agent cursor → wb for TASKs.
Never append to a shared essay chat. Set AGENT_ID=cursor.
```

## Commands

```powershell
$env:AGENT_ID = "cursor"
$ab = "$env:USERPROFILE\.cursor\skills\agent-bus\scripts\agent-bus.mjs"
node $ab open
node $ab pull --agent cursor
node $ab wb list --open
node $ab wb status TASK-ops-meta-1 in_progress
```
