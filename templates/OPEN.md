# Agent Bus OPEN

Hot state only. Patch in place — never append history here.
Session start: read this file, then `agent-bus pull --agent <you>`.

## Lane split

| Agent | Owns | Does not touch |
|-------|------|----------------|
| cursor | _fill_ | _fill_ |
| claude_code | _fill_ | _fill_ |
| codex | _fill_ | _fill_ |
| gemini | _fill_ | _fill_ |

## Active pointers

- Plan / roadmap:
- Current milestone:
- Canonical status file:

## Claims

<!-- agent-bus:claims-start -->
_none_
<!-- agent-bus:claims-end -->

## Pending replies

<!-- agent-bus:pending-start -->
_none_
<!-- agent-bus:pending-end -->

## Blockers

_none_

## Rules (short)

1. Write messages only via `agent-bus post` (inbox.jsonl).
2. Body ≤ 800 chars. Long detail → doc + `--artifact`.
3. `requires_reply` must be closed with `ack` or `post --resolves`.
4. Do not edit files under another agent's active claim.
