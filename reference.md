# agents-bus — reference (v2.0)

## Message schema (one JSON object per inbox.jsonl line)

```json
{
  "id": "cursor-request-billing-split-20260719T114900ab12",
  "ts": "2026-07-19T11:49:00.000Z",
  "from": "cursor",
  "to": ["claude_code"],
  "kind": "request",
  "subject": "TASK-subnotice-2 · PCD honesty before Submit",
  "body": "≤800 chars. Pointers only.",
  "artifacts": ["path/to/file.ts"],
  "thread_id": "phase-a-billing",
  "task_id": "TASK-subnotice-2",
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
| `kind` | yes | From bus.config or defaults |
| `subject` | yes | Prefer include TASK id |
| `body` | yes | Max 800 (config) |
| `artifacts` | no | Paths for detail |
| `thread_id` | no | Group related messages |
| `task_id` | no | **v2** — workboard link |
| `requires_reply` | no | Pending until closed |
| `responds_to` | no | Parent id |
| `resolves` | no | Closes a requires_reply id |

### Resolution rules

Pending message `P` is closed when a later message has:

- `resolves: "P.id"`, or
- `kind: "ack"` and `responds_to: "P.id"`

**Ack does not close the workboard task.** Use `wb status TASK-… done`.

## Workboard schema (v2)

### Task event (`workboard/tasks.jsonl`)

Append-only; **last line per `id` wins**. Materialized snapshot: `tasks.latest.json`.

```json
{
  "id": "TASK-subnotice-1",
  "project": "subnotice",
  "number": 1,
  "title": "…",
  "status": "todo",
  "priority": "high",
  "assignee": "codex",
  "thread_id": "path-a",
  "artifacts": [],
  "evidence": [],
  "created_at": "…",
  "updated_at": "…",
  "created_by": "cursor"
}
```

Statuses: `backlog | todo | in_progress | blocked | review | live_proof | done | cancelled`

### Activity (`workboard/activity.jsonl`)

```json
{
  "id": "act-…",
  "ts": "…",
  "task_id": "TASK-subnotice-1",
  "actor": "cursor",
  "kind": "status_change|comment|evidence|relation|created|update",
  "from_status": "todo",
  "to_status": "in_progress",
  "body": "≤400 chars",
  "refs": []
}
```

### Relation (`workboard/relations.jsonl`)

```json
{
  "id": "rel-…",
  "source": "TASK-a",
  "target": "TASK-b",
  "type": "blocks|subtask|related",
  "ts": "…",
  "actor": "cursor"
}
```

## OPEN.md markers

CLI rewrites on `open` / `post` / `ack` / `claim` / `release`:

```markdown
<!-- agent-bus:claims-start -->
...
<!-- agent-bus:claims-end -->

<!-- agent-bus:pending-start -->
...
<!-- agent-bus:pending-end -->
```

## Cursor file

`cursors/<agent>.json` — `last_seen_id` + `last_seen_ts` (ts used after compact/archive).

## Discovery order

1. `AGENT_BUS_DIR`
2. `.agent-bus/bus.config.json` walking parents
3. `docs/agent_sync/bus.config.json` walking parents

## Concurrency / durability

- Writes use `busRoot/.lock` (mkdir mutex, stale >30s stolen)
- `compact --days N` moves old non-pending lines to `archive.jsonl`
- Bad JSONL lines skipped with warning unless `--strict` (internal)

## Migrating v1 → v2

1. Install skill 2.0.0
2. `agent-bus wb init` (or re-run full `init` on fresh dir)
3. Seed TASKs; point OPEN Now at them
4. Prefer `--task-id` on work-related posts
