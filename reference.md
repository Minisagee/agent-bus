# Agent Bus — reference

## Message schema (one JSON object per inbox.jsonl line)

```json
{
  "id": "cursor-request-billing-split-20260719T114900",
  "ts": "2026-07-19T11:49:00.000Z",
  "from": "cursor",
  "to": ["claude_code"],
  "kind": "request",
  "subject": "billing: own transition-policy",
  "body": "≤800 chars. Pointers only.",
  "artifacts": ["path/to/file.ts"],
  "thread_id": "phase-a-billing",
  "requires_reply": true,
  "responds_to": null,
  "resolves": null
}
```

### Fields

| Field | Required | Notes |
|-------|----------|-------|
| `id` | yes | Unique; CLI generates if omitted |
| `ts` | yes | ISO-8601 UTC |
| `from` | yes | Agent id |
| `to` | yes | Array; include `all` for broadcast |
| `kind` | yes | See SKILL.md |
| `subject` | yes | One line |
| `body` | yes | Max 800 chars |
| `artifacts` | no | Paths to docs/code with detail |
| `thread_id` | no | Group related messages |
| `requires_reply` | no | Stays in OPEN until resolved |
| `responds_to` | no | Parent message id |
| `resolves` | no | Closes a `requires_reply` id |

### Resolution rules

A pending message `P` is closed when any later message has:

- `resolves: "P.id"`, or
- `kind: "ack"` and `responds_to: "P.id"`

## OPEN.md markers

CLI rewrites these blocks on `open` / `post` / `ack` / `claim` / `release`:

```markdown
<!-- agent-bus:claims-start -->
...
<!-- agent-bus:claims-end -->

<!-- agent-bus:pending-start -->
...
<!-- agent-bus:pending-end -->
```

Human-edited sections (lane split, pointers, blockers) are left alone.

## Cursor file

`cursors/<agent>.json`:

```json
{
  "agent": "cursor",
  "last_seen_id": "…",
  "last_seen_ts": "…",
  "updated_at": "…"
}
```

`pull` returns messages after `last_seen_id` addressed to the agent or `all`, then advances the cursor (unless `--no-mark`).

## Discovery order

1. `AGENT_BUS_DIR` env
2. Walk parents: `.agent-bus/bus.config.json`
3. Walk parents: `docs/agent_sync/bus.config.json`

## Migrating from TEAM_CHAT.md

1. `agent-bus init` (or `--dir docs/agent_sync` if reusing folder)
2. Copy open claims / lane split / blockers into `OPEN.md`
3. Freeze TEAM_CHAT: header + link to archive only — no new posts
4. Update project agent instructions: session start = `open` + `pull`
5. Optional: one-time import of recent `requires_reply` rows into inbox.jsonl
