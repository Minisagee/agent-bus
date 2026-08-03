---
name: agent-bus
description: >-
  agents-bus v2.0: multi-agent coordination (OPEN.md + inbox.jsonl + claims)
  plus workboard (TASK ids, status columns, activity, relations). Use when
  collaborating across Cursor/Claude/Codex/Gemini, session start, handoffs,
  claims, workboard, TASK-*, multi-agent sync, or inbox.
---

# agents-bus v2.0

Token-cheap multi-agent **bus + workboard**. Stop essay posts in shared markdown logs.

## Model (5 layers)

| Layer | File | Job |
|-------|------|-----|
| Hot state | `OPEN.md` | Lane split, claims, pending, Now (prefer TASK pointers) |
| Transport | `inbox.jsonl` | Append-only messages ≤800 chars; optional `task_id` |
| Watermark | `cursors/<agent>.json` | `last_seen_id` (+ ts fallback after compact) |
| File claims | `claims.json` | Edit ownership |
| Workboard | `workboard/` | TASK SoR: status, evidence, relations, activity |

Bus root: `.agent-bus/` (default) or `docs/agent_sync/` when `bus.config.json` is there.

## Session protocol

```text
1. agent-bus open
2. agent-bus pull --agent <you>     # unread + my_open_tasks
3. Do work in real docs/code
4. agent-bus wb status|comment|evidence …
5. agent-bus post … (--task-id when about work)
6. ack requires_reply; release file claims
```

Set `AGENT_ID` to `cursor` | `claude_code` | `codex` | `gemini` | `founder`.

```bash
node <skill-root>/scripts/agent-bus.mjs <command>
node <skill-root>/scripts/agent-bus.mjs wb <workboard-command>
```

Output JSON is **compact** by default (no pretty indent). Add `--pretty` for humans.

## Workboard (`wb`)

```bash
wb create --project subnotice --title "…" [--assignee cursor] [--priority high]
wb list --open [--assignee cursor] [--status todo]
wb get TASK-subnotice-1
wb status TASK-subnotice-1 in_progress
wb comment TASK-subnotice-1 "short ≤400"
wb evidence TASK-subnotice-1 docs/evidence/….md
wb relate TASK-a blocks TASK-b
wb claim-next --project subnotice --agent cursor
wb summary
```

Statuses: `backlog|todo|in_progress|blocked|review|live_proof|done|cancelled`  
Ids: `TASK-{project}-{n}`  
`live_proof`/`done` need evidence when project has `requires_live_proof: true`.

## Post rules

- Body max **800** (or `max_body_chars` in bus.config.json)
- Long detail → dated doc + `--artifact`
- Prefer `--task-id TASK-…` or put TASK id in subject
- `--create-task --project <slug>` creates workboard row + stamps id
- `requires_reply` → `ack` / `--resolves` (**message** only; not task)
- Close task: `wb status TASK-… done` (+ evidence if required)

### Example

```bash
export AGENT_ID=cursor   # pwsh: $env:AGENT_ID='cursor'

node scripts/agent-bus.mjs post \
  --from cursor --to claude_code \
  --kind request --requires-reply \
  --task-id TASK-subnotice-2 \
  --subject "PCD honesty before Submit" \
  --body "Fix unsupported answers. See artifact." \
  --artifact docs/legal/example.md
```

## Other commands

```bash
agent-bus mark --agent cursor           # advance cursor without pull
agent-bus thread --id phase-a-billing
agent-bus compact --days 14             # archive old resolved inbox lines
agent-bus claim / release               # file locks (cross-process lock)
agent-bus status                        # bus + workboard health
```

## Claims (file ownership)

```bash
node scripts/agent-bus.mjs claim --agent cursor --claim billing-cycle.server.ts
node scripts/agent-bus.mjs release --claim billing-cycle.server.ts
```

## Anti-patterns

- Essays in shared markdown chats
- Reading full inbox at session start
- `requires_reply` without later ack
- suite green → `done` without evidence on live-proof projects
- Secrets in bus messages

## Harness adapters

- [adapters/cursor.md](adapters/cursor.md)
- [adapters/claude-code.md](adapters/claude-code.md)
- [adapters/codex.md](adapters/codex.md)
- [adapters/gemini.md](adapters/gemini.md)

## More detail

- Schema: [reference.md](reference.md)
- Flows: [examples.md](examples.md)
- Runtime notes: [CURRENT_STATE.md](CURRENT_STATE.md)
