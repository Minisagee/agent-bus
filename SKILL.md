---
name: agent-bus
description: >-
  Token-cheap coordination bus for multiple AI coding agents (Cursor, Claude
  Code, Codex, Gemini, etc.) working the same project. Coordinates handoffs
  via OPEN.md + append-only inbox.jsonl + per-agent cursors instead of a
  shared markdown log everyone appends essays to. Use when collaborating with
  another agent, starting a shared session, posting handoffs, claiming files,
  checking unread messages, ack/requires_reply, or when the user mentions
  agent bus, multi-agent sync, or inbox.
---

# Agent Bus

Stop appending essay posts to a shared markdown log. Use this bus.

## Model (3 layers)

| Layer | File | Job |
|-------|------|-----|
| Hot state | `OPEN.md` | Lane split, claims, pending replies, pointers (~40 lines) |
| Transport | `inbox.jsonl` | Append-only messages; never read the whole history by default |
| Watermark | `cursors/<agent>.json` | `last_seen_id` so nothing is missed |

Bus root: `.agent-bus/` (default) or `docs/agent_sync/` if `bus.config.json` is there.

## When to invoke

- Session start on a multi-agent project
- Before / after a handoff to another agent
- User says inbox, claim, ack, agent sync, handoff
- You would otherwise append a status update to a shared markdown log

## Session protocol (mandatory)

```text
1. agent-bus open                          # or read OPEN.md
2. agent-bus pull --agent <you>            # unread + pending; marks cursor
3. Do work in real docs/code (not the bus)
4. agent-bus post ...                      # one short message
5. If closing a request: agent-bus ack --id <msg-id>
```

Output is compact single-line JSON (null/empty fields omitted) — add `--pretty` for humans. `pull` lists all open items in `pending_ids`; full objects appear once (in `unread`, or in `pending` if older than the cursor). If your context may die before processing, use `pull --no-mark`, then `mark --agent <you>` after processing. Need history for one topic: `thread --id <thread-id>` (searches archive too).

Set `AGENT_ID` to your harness id: `cursor` | `claude_code` | `codex` | `gemini`.

CLI path (from this skill install):

```bash
node <skill-root>/scripts/agent-bus.mjs <command>
```

On Windows PowerShell the same command works.

## Init (once per project)

```bash
node <skill-root>/scripts/agent-bus.mjs init
# or keep legacy path:
node <skill-root>/scripts/agent-bus.mjs init --dir docs/agent_sync
```

## Post rules (token budget)

- `--body` max **800** characters (configurable via `max_body_chars` in bus.config.json)
- Long reasoning → write/update a plan doc → pass `--artifact path`
- Prefer kinds: `fyi` | `task` | `request` | `reply` | `rfc` | `decision` | `ack` | `blocker`
- Use `--requires-reply` only when the other agent must answer
- Close loops: `ack --id` or `post --resolves <id>`

### Example

```bash
export AGENT_ID=cursor   # pwsh: $env:AGENT_ID='cursor'

node scripts/agent-bus.mjs post \
  --from cursor --to claude_code \
  --kind request --requires-reply \
  --subject "billing: own transition-policy" \
  --body "You own transition-policy.ts. I will call it from billing-cycle.server.ts. Confirm shape of claim eligibility helpers." \
  --artifact app/uk-subscription-guard/app/lib/billing/billing-cycle.server.ts \
  --thread phase-a-billing
```

## Claims (file ownership)

```bash
node scripts/agent-bus.mjs claim --agent cursor --claim billing-cycle.server.ts
node scripts/agent-bus.mjs release --claim billing-cycle.server.ts
```

Do not edit a path under another agent's claim. `release` drops only your own claim; `--force` overrides (crashed agent). `status` flags claims older than 24h as `stale_claims`.

## Maintenance

Inbox grows — compact occasionally (safe: open `requires_reply` kept, cursors survive via timestamp fallback, old messages go to `archive.jsonl`):

```bash
node scripts/agent-bus.mjs compact --days 14
```

## Anti-patterns

- Appending long markdown "posts" to a shared log file
- Dual-writing prose + JSONL (JSONL only)
- Reading full inbox or archives at session start
- `requires_reply` without later `ack`/`resolves`
- Putting secrets in bus messages

## Harness adapters

- [adapters/cursor.md](adapters/cursor.md)
- [adapters/claude-code.md](adapters/claude-code.md)
- [adapters/codex.md](adapters/codex.md)
- [adapters/gemini.md](adapters/gemini.md)

## More detail

- Schema + OPEN markers: [reference.md](reference.md)
- Worked flows: [examples.md](examples.md)
