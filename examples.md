# agents-bus v2.0 — examples

## Session start (any agent)

```bash
export AGENT_ID=claude_code
node ~/.claude/skills/agent-bus/scripts/agent-bus.mjs open
node ~/.claude/skills/agent-bus/scripts/agent-bus.mjs pull --agent claude_code
# Inspect: unread, pending_ids, my_open_tasks, workboard
```

## Create task + handoff

```bash
node scripts/agent-bus.mjs post \
  --from cursor --to claude_code \
  --kind task --requires-reply \
  --create-task --project ops-meta \
  --subject "Fix docs folder rules link" \
  --body "Update README pointer only." \
  --assignee claude_code
```

## Workboard updates

```bash
node scripts/agent-bus.mjs wb list --open
node scripts/agent-bus.mjs wb status TASK-ops-meta-2 in_progress
node scripts/agent-bus.mjs wb comment TASK-ops-meta-2 "PR draft ready"
node scripts/agent-bus.mjs wb evidence TASK-ops-meta-2 docs/agent_sync/EXAMPLE.md
node scripts/agent-bus.mjs wb status TASK-ops-meta-2 done
```

## Handoff with required reply + existing TASK

```bash
node scripts/agent-bus.mjs post \
  --from claude_code --to cursor \
  --kind request --requires-reply \
  --task-id TASK-ops-meta-2 \
  --thread docs-link \
  --subject "review docs change" \
  --body "Please ack after quick read of artifact." \
  --artifact docs/agent_sync/DOCS_FOLDER_RULES.md
```

## Partner acknowledges (message only)

```bash
node scripts/agent-bus.mjs ack \
  --agent cursor \
  --id <msg-id> \
  --note "Ack. Reviewed."
# Task stays open until: wb status TASK-… done
```

## Parallel work / claim

```bash
node scripts/agent-bus.mjs claim --agent cursor --claim transition-policy.ts \
  --note "pure decision functions"
node scripts/agent-bus.mjs claim --agent claude_code --claim billing-cycle.server.ts \
  --note "imperative shell; will call transition-policy"
node scripts/agent-bus.mjs release --claim transition-policy.ts
```

## Compact old inbox noise

```bash
node scripts/agent-bus.mjs compact --days 14
node scripts/agent-bus.mjs thread --id docs-link
```

## Status

```bash
node scripts/agent-bus.mjs status --pretty
node scripts/agent-bus.mjs wb summary
```
