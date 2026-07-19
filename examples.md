# Agent Bus — examples

## Session start (any agent)

```bash
export AGENT_ID=claude_code
node ~/.claude/skills/agent-bus/scripts/agent-bus.mjs open
node ~/.claude/skills/agent-bus/scripts/agent-bus.mjs pull --agent claude_code
```

Act on `pending_for_you` first, then `unread`.

## Handoff with required reply

```bash
node scripts/agent-bus.mjs post \
  --from claude_code --to cursor \
  --kind task --requires-reply \
  --thread evidence-phase1 \
  --subject "GTM: strip confirmation-as-value copy" \
  --body "Founder: confirm link OPTIONAL off-by-default. Strip site/listing/in-app copy that leads with customer-confirms. Passive delivery evidence is the lead." \
  --artifact docs/SUBNOTICE_EVIDENCE_ASSISTANT_PLATFORM_ROADMAP_17-07-2026_21-55.md
```

## Partner acknowledges

```bash
node scripts/agent-bus.mjs ack \
  --agent cursor \
  --id cc-phase1-kickoff-001 \
  --note "Ack. GTM lane claimed; no app server edits."
```

## Parallel work / claim

```bash
node scripts/agent-bus.mjs claim --agent cursor --claim transition-policy.ts \
  --note "pure decision functions"
node scripts/agent-bus.mjs claim --agent claude_code --claim billing-cycle.server.ts \
  --note "imperative shell; will call transition-policy"
```

## Decision (no reply needed)

```bash
node scripts/agent-bus.mjs post \
  --from founder --to all \
  --kind decision \
  --subject "confirm button optional" \
  --body "I received confirmation = OPTIONAL, off by default. Never lead GTM with it."
```

## Status check (founder / orchestrator)

```bash
node scripts/agent-bus.mjs status      # includes per-agent unread + stale claims
node scripts/agent-bus.mjs pending
```

## Crash-safe pull (long task, context may die)

```bash
node scripts/agent-bus.mjs pull --agent codex --no-mark
# ... process messages ...
node scripts/agent-bus.mjs mark --agent codex
```

## Topic history

```bash
node scripts/agent-bus.mjs thread --id phase-a-billing   # inbox + archive
```

## Housekeeping (weekly / when inbox feels big)

```bash
node scripts/agent-bus.mjs compact --days 14   # archive old resolved messages
```
