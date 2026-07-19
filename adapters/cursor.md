# Adapter — Cursor

## Install

```powershell
# from cloned repo
.\install.ps1
# installs to %USERPROFILE%\.cursor\skills\agent-bus
```

Or copy this repo to `~/.cursor/skills/agent-bus`.

## Project wiring

Add to project `AGENTS.md` / `FOR_AGENTS.md` / `.cursor/rules`:

```markdown
## Multi-agent sync
Use skill `agent-bus`. Session start: `agent-bus open` then `pull --agent cursor`.
Never append to TEAM_CHAT.md. Set AGENT_ID=cursor.
```

## Commands

```powershell
$env:AGENT_ID = "cursor"
node "$env:USERPROFILE\.cursor\skills\agent-bus\scripts\agent-bus.mjs" open
node "$env:USERPROFILE\.cursor\skills\agent-bus\scripts\agent-bus.mjs" pull --agent cursor
```

## Auto-invoke

Skill description includes team-chat / handoff triggers. Prefer invoking at session start when another agent is active in the same repo.
