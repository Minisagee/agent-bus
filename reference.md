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

`ack` is addressed to the original sender only (not `all`) — keeps other agents' pulls clean. It does not advance your cursor.

### Id generation

`<from>-<kind>-<subject-slug>-<YYYYMMDDHHMMSS><4 random chars>` — collision-safe for same-second posts.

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

`pull` returns messages after `last_seen_id` addressed to the agent or `all` (own messages excluded), then advances the cursor (unless `--no-mark`). If `last_seen_id` is no longer in the inbox (compacted), `last_seen_ts` is used — full history is never replayed. `mark --agent <id> [--id <msg-id>]` advances the cursor explicitly (two-phase pull for crash safety).

## Compaction & archive

`compact --days N` (default 14) moves messages older than N days to `archive.jsonl`, except open `requires_reply`. `thread --id <t>` reads both files. Corrupt JSONL lines (merge conflicts) are skipped with a warning, not fatal; `--strict` on read paths restores old behavior.

## Concurrency

Mutating commands (`post`, `ack`, `claim`, `release`, `compact`) take a cross-process lock (`.lock/` dir, atomic mkdir; stale after 30s). `claims.json` races and OPEN.md clobbering are eliminated. `.lock/` is gitignored by `init`.

## Discovery order

1. `AGENT_BUS_DIR` env
2. Walk parents: `.agent-bus/bus.config.json`
3. Walk parents: `docs/agent_sync/bus.config.json`

## Migrating from a shared markdown chat log

1. `agent-bus init` (or `--dir docs/agent_sync` if reusing an existing folder)
2. Copy open claims / lane split / blockers into `OPEN.md`
3. Freeze the old log: header + link to its archive only — no new posts
4. Update project agent instructions: session start = `open` + `pull`
5. Optional: one-time import of recent `requires_reply` rows into inbox.jsonl
