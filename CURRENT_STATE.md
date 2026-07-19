# agent-bus — current state

## 2026-07-19 — reliability + token-economy pass (v0.2)

Bottleneck audit of `scripts/agent-bus.mjs`; all fixes tested (init/post/pull/ack/claim/release/compact/thread/mark/status + 8-way concurrent post race + corrupt-line + post-compaction cursor).

Correctness fixes:
- Cursor `last_seen_ts` fallback when `last_seen_id` missing — no full-history replay after compaction.
- `ack` no longer advances cursor (was skipping unread posted since last pull).
- Message ids get 4-char random suffix — same-second posts no longer collide.
- Cross-process lock (`.lock/` atomic mkdir, 30s stale-steal, exit-hook release) around post/ack/claim/release/compact — kills claims.json and OPEN.md races.
- Corrupt JSONL lines skipped with warning instead of bricking bus.
- `release` checks ownership; `--force` to override.

Token economy:
- Output compact single-line JSON, null/empty fields omitted; `--pretty` opt-in.
- `ack` addressed to sender only (was broadcast to `all`).
- Own messages excluded from own `pull`.
- `pull` dedupes pending vs unread (`pending_ids` + full object once).
- Single inbox read per command (was double in open/pull/post).
- `bus.config.json` `max_body_chars` + `kinds` now respected.

New commands: `compact --days N` (archive.jsonl), `thread --id`, `mark --agent [--id]`.
`status` adds `unread_by_agent` + `stale_claims` (>24h).
`init` writes `.gitignore` (`.lock/`).

Docs updated: SKILL.md, reference.md, README.md, examples.md.
