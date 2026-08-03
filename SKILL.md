---
name: agent-bus
description: >-
  agents-bus v2.1: multi-agent coordination (OPEN.md + inbox + claims + workboard)
  with sync/me session starter, nack, and idempotent posts. Use when collaborating
  across Cursor/Claude/Codex/Gemini, session start, handoffs, TASK-*, or inbox.
---

# agents-bus v2.1

Token-cheap multi-agent **bus + workboard**. Stop essay posts in shared markdown logs.

## Session protocol (mandatory)

```text
1. agent-bus sync --agent <you>          # preferred (or: me)
   # crash-safe: sync --no-mark → work → mark
2. read <app>/AGENTS.md if coding
3. work; wb status/comment/evidence on transitions
4. post … (--task-id when about work)
5. ack or nack for requires_reply
6. release file claims
```

**Do not** mark reads before finishing crash-sensitive work unless you accept losing unread. Prefer `sync --no-mark` then `mark` after.

Set `AGENT_ID` to `cursor` | `claude_code` | `codex` | `gemini` | `founder`.

```bash
node <skill-root>/scripts/agent-bus.mjs sync --agent $AGENT_ID
node <skill-root>/scripts/agent-bus.mjs wb list --open
```

## Model (5 layers)

| Layer | File | Job |
|-------|------|-----|
| Hot state | `OPEN.md` | Lane split, claims, pending, Now (prefer TASK pointers) |
| Transport | `inbox.jsonl` | Append-only ≤800; optional `task_id`, `idempotent_key` |
| Watermark | `cursors/<agent>.json` | survives compact via ts fallback |
| File claims | `claims.json` | Edit locks |
| Workboard | `workboard/` | TASK SoR |

## Workboard

```bash
wb create --project <slug> --title "…"
wb status TASK-x in_progress   # same status again → noop, no activity line
wb evidence TASK-x path.md
wb comment TASK-x "≤400 chars"
```

`live_proof`/`done` need evidence on requires_live_proof projects.

## Post / ack / nack

```bash
# handoff
post --from cursor --to claude_code --kind request --requires-reply \
  --task-id TASK-ops-meta-1 --subject "…" --body "…"

# close message (not TASK)
ack --agent me --id <msg-id>
nack --agent me --id <msg-id> --note "blocked: no OPS_SECRET"
# optional: --task-status blocked (explicit only)

# retries (MCP/scripts)
post … --idempotent-key "run-42-step-1"
# same key+payload → duplicate:true; same key+diff payload → CONFLICT
# window = active inbox only (not archive after compact)
```

## Other commands

`mark` · `thread` · `compact` · `claim`/`release` · `status --agent` · `pull` (legacy)

## Anti-patterns

- Essay OPEN / shared chat  
- Suite green → done without evidence  
- Silent drop of requires_reply (use ack **or** nack)  
- Assume idempotent_key works after compact  
- Secrets in bus  

## Detail

- [reference.md](reference.md) · [examples.md](examples.md) · [CURRENT_STATE.md](CURRENT_STATE.md)
- Adapters under `adapters/`
