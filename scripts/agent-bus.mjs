#!/usr/bin/env node
/**
 * agents-bus v2.1 — multi-agent coordination + workboard.
 * Zero dependencies. Works on Windows / macOS / Linux (Node 18+).
 *
 * Usage:
 *   node scripts/agent-bus.mjs <command> [options]
 *   node scripts/agent-bus.mjs wb <workboard-cmd> ...
 *   Or: agent-bus <command> after npm link / PATH install
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import {
  boardSummary,
  createTask,
  ensureWorkboard,
  extractTaskId,
  listTasks,
  loadRelations,
  loadTasksLatest,
  materializeLatest,
  runWbCommand,
  setStatus as wbSetStatus,
  STATUSES,
  wbUsage,
  workboardDir,
} from "./workboard.mjs";
import { buildViewerHtml } from "./viewer-html.mjs";
import { installHook as installClaimGuard } from "./claim-guard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const BUS_SEMVER = "2.2.0";
const BUS_SCHEMA = 2;
const DEFAULT_MAX_BODY = 800;
const MAX_IDEMPOTENT_KEY = 128;
const DEFAULT_KINDS = [
  "fyi",
  "task",
  "request",
  "reply",
  "rfc",
  "decision",
  "ack",
  "nack",
  "blocker",
  "claim",
  "release",
];
const LOCK_TIMEOUT_MS = 5000;
const LOCK_STALE_MS = 30000;
const STALE_CLAIM_HOURS = 24;

function die(msg, code = 1) {
  console.error(`agent-bus: ${msg}`);
  process.exit(code);
}

function warn(msg) {
  console.error(`agent-bus (warn): ${msg}`);
}

function usage() {
  console.log(`agents-bus v${BUS_SEMVER} — multi-agent bus + workboard

Commands:
  init [--dir .agent-bus] [--force]   Scaffold bus + workboard in current project
  sync|me --agent <id> [--no-mark] [--strict-version] [--full-open]
                                      Session starter: unread + tasks + version check
  open                                Print OPEN.md + pending + workboard summary
  pull --agent <id> [--no-mark]       Unread + my_open_tasks (default: mark seen)
  post --from <id> --to <id[,id]> --kind <k> --subject <s> [--body <b>]
       [--thread <id>] [--requires-reply] [--responds-to <id>] [--resolves <id>]
       [--task-id TASK-…] [--create-task --project <slug>]
       [--idempotent-key <k>] [--artifact <path>]...
  ack --agent <id> --id <msg-id> [--note <text>]
  nack --agent <id> --id <msg-id> [--note <text>] [--task-status blocked]
  mark --agent <id> [--id <msg-id>]   Advance cursor (to latest, or to given id)
  pending [--agent <id>]              Open requires_reply messages
  thread --id <thread-id>             All messages in a thread
  claim --agent <id> --claim <name> [--note <text>]
  release --claim <name> [--force]    Release own claim (--force for others')
  compact [--days 14]                 Archive old resolved messages to archive.jsonl
  status [--agent <id>]               Bus + workboard health (+ per-agent filter)
  view [--write] [--inbox-limit N]    Regenerate read-only board HTML (file:// ok)
  guard install                       Pre-commit hook: block commits on files other agents claimed
  wb <cmd> ...                        Workboard (TASK ids, status, evidence, relations)

MCP (optional): node scripts/mcp-server.mjs  — see README

Crash-safe session: sync --no-mark → work → mark   (see SKILL.md)
Idempotency keys search active inbox.jsonl only (not archive after compact).

Output is compact JSON by default; add --pretty for indented.

Env:
  AGENT_BUS_DIR   Override bus directory (absolute or relative to cwd)
  AGENT_ID        Default --agent / --from
  AGENT_SESSION   Optional session id: claims and claim-guard tell two windows of one agent apart

Find bus: walk parents for .agent-bus/bus.config.json or docs/agent_sync/bus.config.json
`);
  console.log("\n" + wbUsage());
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      args._.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        args[key] = true;
      } else {
        if (key === "artifact" || key === "to") {
          if (!Array.isArray(args[key])) args[key] = [];
          args[key].push(next);
        } else {
          args[key] = next;
        }
        i++;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

let PRETTY = false;
function emit(obj) {
  console.log(PRETTY ? JSON.stringify(obj, null, 2) : JSON.stringify(obj));
}

function findBusRoot(start = process.cwd()) {
  if (process.env.AGENT_BUS_DIR) {
    const p = path.resolve(process.cwd(), process.env.AGENT_BUS_DIR);
    if (fs.existsSync(path.join(p, "bus.config.json"))) return p;
    die(`AGENT_BUS_DIR set but no bus.config.json at ${p}`);
  }
  let dir = path.resolve(start);
  for (;;) {
    for (const rel of [".agent-bus", path.join("docs", "agent_sync")]) {
      const candidate = path.join(dir, rel);
      if (fs.existsSync(path.join(candidate, "bus.config.json"))) return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function requireBus() {
  const root = findBusRoot();
  if (!root) {
    die(
      "no bus found. Run: node scripts/agent-bus.mjs init\n" +
        "  (looks for .agent-bus/ or docs/agent_sync/ with bus.config.json)"
    );
  }
  return root;
}

function readConfig(busRoot) {
  const cfgPath = path.join(busRoot, "bus.config.json");
  try {
    return JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  } catch {
    return {};
  }
}

function maxBody(cfg) {
  return Number(cfg.max_body_chars) > 0 ? Number(cfg.max_body_chars) : DEFAULT_MAX_BODY;
}

function validKinds(cfg) {
  const set = new Set(
    Array.isArray(cfg.kinds) && cfg.kinds.length ? cfg.kinds : DEFAULT_KINDS
  );
  // v2.1 always allows nack even if bus.config frozen at v2.0 kinds list
  set.add("nack");
  return set;
}

function versionReport(cfg = {}) {
  const busSemver = cfg.semver ? String(cfg.semver) : null;
  const busSchema =
    cfg.version !== undefined && cfg.version !== null ? cfg.version : null;
  const warnings = [];
  let version_ok = true;

  if (busSemver && busSemver !== BUS_SEMVER) {
    warnings.push(`bus.config.semver=${busSemver} cli=${BUS_SEMVER}`);
    const bMaj = busSemver.split(".")[0];
    const cMaj = BUS_SEMVER.split(".")[0];
    if (bMaj !== cMaj) {
      version_ok = false;
      warnings.push(`major semver mismatch (bus ${bMaj} vs cli ${cMaj})`);
    }
  }
  if (busSchema !== null && Number(busSchema) !== BUS_SCHEMA) {
    warnings.push(`bus.config.version=${busSchema} expected schema ${BUS_SCHEMA}`);
    if (Number(busSchema) < BUS_SCHEMA) {
      // older schema still usable for read
      if (Number(busSchema) < 1) version_ok = false;
    }
  }
  // Infer lag when monorepo has workboard but very old config
  return {
    cli_version: BUS_SEMVER,
    bus_schema: busSchema ?? BUS_SCHEMA,
    bus_semver: busSemver,
    version_ok,
    version_warnings: warnings,
  };
}

function extractOpenNow(busRoot) {
  const openPath = path.join(busRoot, "OPEN.md");
  if (!fs.existsSync(openPath)) {
    return { now_count: 0, lines: [], path: null };
  }
  const text = fs.readFileSync(openPath, "utf8");
  const m = text.match(/##\s+Now[\s\S]*?(?=\n##\s+|$)/i);
  if (!m) return { now_count: 0, lines: [], path: "OPEN.md" };
  const lines = m[0]
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => /^(\d+\.|[-*])\s|TASK-/i.test(l.trim()))
    .slice(0, 20);
  return { now_count: lines.length, lines, path: "OPEN.md" };
}

function payloadFingerprint({ from, to, kind, subject, body, task_id }) {
  const toKey = Array.isArray(to) ? to.join(",") : String(to || "");
  return [from, toKey, kind, subject || "", body || "", task_id || ""].join(
    "\u0001"
  );
}

function findByIdempotentKey(messages, from, key) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.from === from && m.idempotent_key === key) return m;
  }
  return null;
}

function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function readJson(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

/**
 * Tolerant JSONL reader: a corrupt line (e.g. merge-conflict marker) must not
 * brick the bus. Bad lines are skipped with a warning; --strict dies instead.
 */
function readInbox(busRoot, { strict = false } = {}) {
  const file = path.join(busRoot, "inbox.jsonl");
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, "utf8");
  const out = [];
  let bad = 0;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      const m = JSON.parse(line);
      if (m && m.id) out.push(m);
      else bad++;
    } catch {
      if (strict) die(`invalid JSONL at line ${i + 1} in ${file}`);
      bad++;
    }
  }
  if (bad) warn(`${bad} unparseable line(s) skipped in ${file} — check for merge conflicts`);
  return out;
}

function appendInbox(busRoot, msg) {
  const file = path.join(busRoot, "inbox.jsonl");
  fs.appendFileSync(file, JSON.stringify(msg) + "\n", "utf8");
}

/**
 * Cross-process mutex via atomic mkdir. Guards inbox append + claims.json +
 * OPEN.md rewrite against concurrent agents. Stale locks (>30s) are stolen.
 */
function withLock(busRoot, fn) {
  const lockDir = path.join(busRoot, ".lock");
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      fs.mkdirSync(lockDir);
      break;
    } catch {
      try {
        const st = fs.statSync(lockDir);
        if (Date.now() - st.mtimeMs > LOCK_STALE_MS) {
          fs.rmdirSync(lockDir);
          continue;
        }
      } catch {
        continue; // lock vanished between attempts
      }
      if (Date.now() > deadline) die("bus locked by another agent for >5s. Retry.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  // die() exits mid-fn and skips finally — release on process exit too.
  const cleanup = () => {
    try {
      fs.rmdirSync(lockDir);
    } catch {}
  };
  process.once("exit", cleanup);
  try {
    return fn();
  } finally {
    cleanup();
  }
}

function slugId(from, kind, subject) {
  const base = `${from}-${kind}-${subject}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const ts = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base}-${ts}${rand}`;
}

function cursorPath(busRoot, agent) {
  return path.join(busRoot, "cursors", `${agent}.json`);
}

function getCursor(busRoot, agent) {
  return readJson(cursorPath(busRoot, agent), { agent, last_seen_id: null, last_seen_ts: null });
}

function setCursor(busRoot, agent, msg) {
  writeJson(cursorPath(busRoot, agent), {
    agent,
    last_seen_id: msg.id,
    last_seen_ts: msg.ts,
    updated_at: new Date().toISOString(),
  });
}

function isAddressedTo(msg, agent) {
  const to = msg.to || [];
  return to.includes("all") || to.includes(agent);
}

function resolvedIds(messages) {
  const set = new Set();
  for (const m of messages) {
    if (m.resolves) set.add(m.resolves);
    if (m.kind === "ack" && m.responds_to) set.add(m.responds_to);
  }
  return set;
}

function pendingMessages(messages, agent = null) {
  const done = resolvedIds(messages);
  return messages.filter((m) => {
    if (!m.requires_reply) return false;
    if (done.has(m.id)) return false;
    if (agent && !isAddressedTo(m, agent)) return false;
    return true;
  });
}

/**
 * Unread = messages after the cursor, addressed to the agent, not authored by
 * the agent (own broadcasts are noise). If last_seen_id is gone (compaction),
 * fall back to last_seen_ts instead of replaying full history.
 */
function unreadSince(messages, agent, cursor) {
  let candidates;
  const idx = cursor?.last_seen_id
    ? messages.findIndex((m) => m.id === cursor.last_seen_id)
    : -1;
  if (idx >= 0) {
    candidates = messages.slice(idx + 1);
  } else if (cursor?.last_seen_ts) {
    candidates = messages.filter((m) => m.ts > cursor.last_seen_ts);
  } else {
    candidates = messages;
  }
  return candidates.filter((m) => m.from !== agent && isAddressedTo(m, agent));
}

const PENDING_START = "<!-- agent-bus:pending-start -->";
const PENDING_END = "<!-- agent-bus:pending-end -->";
const CLAIMS_START = "<!-- agent-bus:claims-start -->";
const CLAIMS_END = "<!-- agent-bus:claims-end -->";

function syncOpenSections(busRoot, messages = null) {
  if (!messages) messages = readInbox(busRoot);
  const pending = pendingMessages(messages);
  const openPath = path.join(busRoot, "OPEN.md");
  if (!fs.existsSync(openPath)) return pending;
  let text = fs.readFileSync(openPath, "utf8");
  const claimsFile = path.join(busRoot, "claims.json");
  const claims = readJson(claimsFile, { claims: [] }).claims || [];

  const pendingBlock =
    PENDING_START +
    "\n" +
    (pending.length
      ? pending
          .map(
            (m) =>
              `- \`${m.id}\` · **${m.from}→${(m.to || []).join(",")}** · ${m.kind} · ${m.subject}`
          )
          .join("\n")
      : "_none_") +
    "\n" +
    PENDING_END;

  const claimsBlock =
    CLAIMS_START +
    "\n" +
    (claims.length
      ? claims
          .map(
            (c) =>
              `- \`${c.name}\` · **${c.agent}** · since ${c.since}${c.note ? ` · ${c.note}` : ""}`
          )
          .join("\n")
      : "_none_") +
    "\n" +
    CLAIMS_END;

  text = replaceMarked(text, PENDING_START, PENDING_END, pendingBlock);
  text = replaceMarked(text, CLAIMS_START, CLAIMS_END, claimsBlock);
  fs.writeFileSync(openPath, text, "utf8");
  return pending;
}

function replaceMarked(text, start, end, replacement) {
  const i = text.indexOf(start);
  const j = text.indexOf(end);
  if (i === -1 || j === -1 || j < i) {
    // append sections at end if markers missing
    return text.trimEnd() + "\n\n## Pending replies\n\n" + replacement + "\n";
  }
  return text.slice(0, i) + replacement + text.slice(j + end.length);
}

function cmdInit(args) {
  const rel = args.dir || ".agent-bus";
  const busRoot = path.resolve(process.cwd(), rel);
  if (fs.existsSync(path.join(busRoot, "bus.config.json")) && !args.force) {
    die(`bus already exists at ${busRoot} (use --force)`);
  }
  fs.mkdirSync(path.join(busRoot, "cursors"), { recursive: true });

  const tplRoot = path.join(SKILL_ROOT, "templates");
  copyIfExists(path.join(tplRoot, "OPEN.md"), path.join(busRoot, "OPEN.md"), args.force);
  copyIfExists(
    path.join(tplRoot, "bus.config.json"),
    path.join(busRoot, "bus.config.json"),
    args.force
  );
  if (!fs.existsSync(path.join(busRoot, "inbox.jsonl")) || args.force) {
    fs.writeFileSync(path.join(busRoot, "inbox.jsonl"), "", "utf8");
  }
  if (!fs.existsSync(path.join(busRoot, "claims.json")) || args.force) {
    writeJson(path.join(busRoot, "claims.json"), { claims: [] });
  }
  const giPath = path.join(busRoot, ".gitignore");
  if (!fs.existsSync(giPath)) {
    fs.writeFileSync(giPath, ".lock/\n", "utf8");
  }

  ensureWorkboard(busRoot);
  materializeLatest(busRoot);

  const cfg = readConfig(busRoot);
  cfg.version = BUS_SCHEMA;
  cfg.semver = BUS_SEMVER;
  cfg.name = cfg.name || "agents-bus";
  cfg.created_at = cfg.created_at || new Date().toISOString();
  cfg.updated_at = new Date().toISOString();
  cfg.project_root_hint = path.relative(busRoot, process.cwd()) || ".";
  cfg.workboard = cfg.workboard || { enabled: true, dir: "workboard" };
  if (!Array.isArray(cfg.kinds) || !cfg.kinds.includes("nack")) {
    cfg.kinds = [...DEFAULT_KINDS];
  }
  cfg.notes =
    cfg.notes ||
    "agents-bus v2.2.0: sync/me + nack + idempotent_key + workboard + view + MCP + claim-guard. No essay logs.";
  writeJson(path.join(busRoot, "bus.config.json"), cfg);

  console.log(`Initialized agents-bus v${BUS_SEMVER} at ${busRoot}`);
  console.log(
    `Next: set AGENT_ID, then: node ${path.relative(process.cwd(), path.join(SKILL_ROOT, "scripts", "agent-bus.mjs"))} sync --agent <you>`
  );
}

function copyIfExists(src, dest, force) {
  if (!fs.existsSync(src)) return;
  if (fs.existsSync(dest) && !force) return;
  fs.copyFileSync(src, dest);
}

function cmdOpen() {
  const busRoot = requireBus();
  const messages = readInbox(busRoot);
  const pending = syncOpenSections(busRoot, messages);
  ensureWorkboard(busRoot);
  const openPath = path.join(busRoot, "OPEN.md");
  console.log(fs.readFileSync(openPath, "utf8"));
  const board = boardSummary(busRoot);
  console.log(`\n---\nagents_bus: v${BUS_SEMVER}`);
  console.log(`pending_count: ${pending.length}`);
  console.log(`workboard_open: ${board.open_count} (total ${board.total})`);
  console.log(`by_status: ${JSON.stringify(board.by_status)}`);
  console.log(`bus: ${busRoot}`);
}

function cmdPull(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("pull requires --agent or AGENT_ID");
  const busRoot = requireBus();
  const cfg = readConfig(busRoot);
  const v = versionReport(cfg);
  if (args["strict-version"] && !v.version_ok) {
    die(`version mismatch: ${v.version_warnings.join("; ")}`);
  }
  for (const w of v.version_warnings) warn(w);

  const messages = readInbox(busRoot);
  syncOpenSections(busRoot, messages);
  ensureWorkboard(busRoot);
  const cursor = getCursor(busRoot, agent);
  const unread = unreadSince(messages, agent, cursor);
  const mark = args.mark !== false && args["no-mark"] !== true;

  const unreadIds = new Set(unread.map((m) => m.id));
  const pendingForYou = pendingMessages(messages, agent);

  const myTasks = listTasks(busRoot, { assignee: agent, open: true }).map((t) => ({
    id: t.id,
    status: t.status,
    priority: t.priority,
    title: t.title,
  }));

  const claims = readJson(path.join(busRoot, "claims.json"), { claims: [] }).claims || [];
  const now = Date.now();
  const staleClaims = claims
    .filter((c) => c.since && now - Date.parse(c.since) > STALE_CLAIM_HOURS * 3600000)
    .map((c) => c.name);

  const out = {
    agents_bus: BUS_SEMVER,
    ...v,
    agent,
    bus: busRoot,
    unread_count: unread.length,
    pending_ids: pendingForYou.map((m) => m.id),
    pending: pendingForYou.filter((m) => !unreadIds.has(m.id)).map(compactMsg),
    unread: unread.map(compactMsg),
    my_open_tasks: myTasks,
    workboard: boardSummary(busRoot),
    stale_claims: staleClaims,
  };

  if (!args._silent) {
    emit(out);
  }
  if (mark && unread.length) {
    setCursor(busRoot, agent, unread[unread.length - 1]);
  }
  return { out, busRoot, agent };
}

/**
 * Session starter (v2.1): pull envelope + open Now excerpt + protocol hint.
 * Prefer: sync --no-mark → work → mark  when crash-sensitive.
 */
function cmdSync(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("sync requires --agent or AGENT_ID");
  const { out, busRoot } = cmdPull({ ...args, _silent: true });
  const open_excerpt = extractOpenNow(busRoot);
  const protocol = [
    "ack/nack close messages only — TASK done needs wb status",
    "crash-safe: sync --no-mark then mark after work",
    "post with --task-id; status transitions on workboard",
    "idempotent_key only covers active inbox (not archive after compact)",
  ];
  const syncOut = {
    ...out,
    open_excerpt,
    protocol,
  };
  if (args["full-open"]) {
    syncOut.open_md = fs.existsSync(path.join(busRoot, "OPEN.md"))
      ? fs.readFileSync(path.join(busRoot, "OPEN.md"), "utf8")
      : null;
  }
  emit(syncOut);
}

function cmdMe(args) {
  if (!args.agent && !process.env.AGENT_ID) {
    die("me requires AGENT_ID or --agent");
  }
  cmdSync(args);
}

/** Omit null/empty/false fields — every emitted char costs tokens downstream. */
function compactMsg(m) {
  const out = {
    id: m.id,
    ts: m.ts,
    from: m.from,
    to: m.to,
    kind: m.kind,
    subject: m.subject,
  };
  if (m.body) out.body = m.body;
  if (m.artifacts && m.artifacts.length) out.artifacts = m.artifacts;
  if (m.thread_id) out.thread_id = m.thread_id;
  if (m.task_id) out.task_id = m.task_id;
  if (m.idempotent_key) out.idempotent_key = m.idempotent_key;
  if (m.requires_reply) out.requires_reply = true;
  if (m.responds_to) out.responds_to = m.responds_to;
  if (m.resolves) out.resolves = m.resolves;
  return out;
}

function cmdPost(args) {
  const from = args.from || process.env.AGENT_ID;
  if (!from) die("post requires --from or AGENT_ID");
  const toRaw = args.to;
  if (!toRaw) die("post requires --to <agent[,agent]|all>");
  const to = (Array.isArray(toRaw) ? toRaw.join(",") : toRaw)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const busRoot = requireBus();
  const cfg = readConfig(busRoot);
  const kinds = validKinds(cfg);
  const kind = args.kind;
  if (!kind || !kinds.has(kind)) {
    die(`post requires --kind one of: ${[...kinds].join(", ")}`);
  }
  let subject = args.subject;
  if (!subject) die("post requires --subject");
  let body = args.body || "";
  const limit = maxBody(cfg);
  if (body.length > limit) {
    die(`body exceeds ${limit} chars (${body.length}). Put detail in a doc and pass --artifact`);
  }
  const artifacts = Array.isArray(args.artifact)
    ? args.artifact
    : args.artifact
      ? [args.artifact]
      : [];

  let idempKey = args["idempotent-key"] || args.idempotent_key || null;
  if (idempKey !== null && idempKey !== undefined) {
    idempKey = String(idempKey);
    if (idempKey.length === 0) die("--idempotent-key must be non-empty");
    if (idempKey.length > MAX_IDEMPOTENT_KEY) {
      die(`--idempotent-key max ${MAX_IDEMPOTENT_KEY} chars`);
    }
  }

  const result = withLock(busRoot, () => {
    ensureWorkboard(busRoot);
    let taskId =
      args["task-id"] || extractTaskId(subject) || extractTaskId(body) || null;
    let createdTask = null;

    if (args["create-task"]) {
      const project = args.project;
      if (!project) die("--create-task requires --project <slug>");
      createdTask = createTask(busRoot, {
        project,
        title: subject,
        status: args["task-status"] || "todo",
        priority: args.priority || "medium",
        assignee:
          args.assignee ||
          (to.length === 1 && to[0] !== "all" ? to[0] : null),
        thread: args.thread || null,
        artifacts,
        actor: from,
      });
      taskId = createdTask.id;
      if (!extractTaskId(body)) {
        body = `${taskId}: ${body}`.slice(0, limit);
      }
    }

    if (taskId && !extractTaskId(subject)) {
      subject = `${taskId} · ${subject}`;
      if (subject.length > 200) subject = subject.slice(0, 200);
    }

    const existing = readInbox(busRoot);

    const fingerprint = payloadFingerprint({
      from,
      to,
      kind,
      subject,
      body,
      task_id: taskId,
    });

    if (idempKey) {
      const prior = findByIdempotentKey(existing, from, idempKey);
      if (prior) {
        const priorFp = payloadFingerprint({
          from: prior.from,
          to: prior.to,
          kind: prior.kind,
          subject: prior.subject,
          body: prior.body || "",
          task_id: prior.task_id || null,
        });
        if (priorFp === fingerprint) {
          return { msg: prior, createdTask: null, duplicate: true };
        }
        die(
          `idempotent_key conflict: key already used with different payload (msg ${prior.id}). Use a new key or same body/subject/kind/to/task_id.`
        );
      }
    }

    const msg = {
      id: args.id || slugId(from, kind, subject),
      ts: new Date().toISOString(),
      from,
      to,
      kind,
      subject,
      body,
      artifacts,
      thread_id: args.thread || null,
      task_id: taskId,
      requires_reply: !!args["requires-reply"],
      responds_to: args["responds-to"] || null,
      resolves: args.resolves || null,
    };
    if (idempKey) msg.idempotent_key = idempKey;

    if (existing.some((m) => m.id === msg.id)) die(`duplicate id: ${msg.id}`);
    appendInbox(busRoot, msg);
    syncOpenSections(busRoot, [...existing, msg]);
    return { msg, createdTask, duplicate: false };
  });

  emit({
    ok: true,
    agents_bus: BUS_SEMVER,
    message: compactMsg(result.msg),
    ...(result.duplicate ? { duplicate: true } : {}),
    ...(result.createdTask ? { created_task: result.createdTask } : {}),
  });
}

function cmdAck(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("ack requires --agent or AGENT_ID");
  const id = args.id;
  if (!id) die("ack requires --id <msg-id>");
  const busRoot = requireBus();
  const cfg = readConfig(busRoot);

  const msg = withLock(busRoot, () => {
    const messages = readInbox(busRoot);
    const target = messages.find((m) => m.id === id);
    if (!target) die(`message not found: ${id}`);

    const note = args.note || `Ack ${id}`;
    const m = {
      id: slugId(agent, "ack", id),
      ts: new Date().toISOString(),
      from: agent,
      to: [target.from],
      kind: "ack",
      subject: `ack: ${target.subject}`,
      body: note.slice(0, maxBody(cfg)),
      artifacts: [],
      thread_id: target.thread_id || null,
      task_id: target.task_id || null,
      requires_reply: false,
      responds_to: id,
      resolves: id,
    };
    appendInbox(busRoot, m);
    syncOpenSections(busRoot, [...messages, m]);
    return m;
  });
  emit({ ok: true, resolved: id, message: compactMsg(msg) });
}

function cmdNack(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("nack requires --agent or AGENT_ID");
  const id = args.id;
  if (!id) die("nack requires --id <msg-id>");
  const busRoot = requireBus();
  const cfg = readConfig(busRoot);
  const taskStatus = args["task-status"] || null;

  const result = withLock(busRoot, () => {
    const messages = readInbox(busRoot);
    const target = messages.find((m) => m.id === id);
    if (!target) die(`message not found: ${id}`);

    const note = args.note || `Nack ${id}`;
    const m = {
      id: slugId(agent, "nack", id),
      ts: new Date().toISOString(),
      from: agent,
      to: [target.from],
      kind: "nack",
      subject: `nack: ${target.subject}`,
      body: note.slice(0, maxBody(cfg)),
      artifacts: [],
      thread_id: target.thread_id || null,
      task_id: target.task_id || null,
      requires_reply: false,
      responds_to: id,
      resolves: id,
    };
    appendInbox(busRoot, m);
    let task = null;
    if (taskStatus) {
      const tid = target.task_id || extractTaskId(target.subject);
      if (!tid) {
        die("--task-status set but target message has no task_id");
      }
      ensureWorkboard(busRoot);
      task = wbSetStatus(busRoot, tid, taskStatus, agent, note);
    }
    syncOpenSections(busRoot, [...messages, m]);
    return { msg: m, task };
  });
  emit({
    ok: true,
    resolved: id,
    nack: true,
    message: compactMsg(result.msg),
    ...(result.task ? { task: result.task } : {}),
  });
}

function cmdMark(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("mark requires --agent or AGENT_ID");
  const busRoot = requireBus();
  const messages = readInbox(busRoot);
  if (!messages.length) die("inbox empty, nothing to mark");
  let target;
  if (args.id) {
    target = messages.find((m) => m.id === args.id);
    if (!target) die(`message not found: ${args.id}`);
  } else {
    target = messages[messages.length - 1];
  }
  setCursor(busRoot, agent, target);
  emit({ ok: true, agent, last_seen_id: target.id, last_seen_ts: target.ts });
}

function cmdPending(args) {
  const busRoot = requireBus();
  const messages = readInbox(busRoot);
  const agent = args.agent || null;
  const list = pendingMessages(messages, agent).map(compactMsg);
  emit({ count: list.length, pending: list });
}

function cmdThread(args) {
  const id = args.id;
  if (!id) die("thread requires --id <thread-id>");
  const busRoot = requireBus();
  const inThread = readInbox(busRoot).filter((m) => m.thread_id === id);
  const archFile = path.join(busRoot, "archive.jsonl");
  if (fs.existsSync(archFile)) {
    const archived = fs
      .readFileSync(archFile, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .flatMap((l) => {
        try {
          const m = JSON.parse(l);
          return m.thread_id === id ? [m] : [];
        } catch {
          return [];
        }
      });
    inThread.unshift(...archived);
  }
  emit({ thread_id: id, count: inThread.length, messages: inThread.map(compactMsg) });
}

function cmdClaim(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("claim requires --agent or AGENT_ID");
  const name = args.claim;
  if (!name) die("claim requires --claim <name>");
  const busRoot = requireBus();
  const file = path.join(busRoot, "claims.json");
  withLock(busRoot, () => {
    const data = readJson(file, { claims: [] });
    const existing = data.claims.find((c) => c.name === name);
    if (existing) die(`claim already held by ${existing.agent}: ${name}`);
    data.claims.push({
      name,
      agent,
      ...(process.env.AGENT_SESSION ? { session: process.env.AGENT_SESSION } : {}),
      since: new Date().toISOString(),
      note: args.note || "",
    });
    writeJson(file, data);

    appendInbox(busRoot, {
      id: slugId(agent, "claim", name),
      ts: new Date().toISOString(),
      from: agent,
      to: ["all"],
      kind: "claim",
      subject: `claim ${name}`,
      body: (args.note || `Claimed ${name}`).slice(0, DEFAULT_MAX_BODY),
      artifacts: [],
      thread_id: null,
      requires_reply: false,
      responds_to: null,
      resolves: null,
    });
    syncOpenSections(busRoot);
  });
  emit({ ok: true, claim: name, agent });
}

function cmdRelease(args) {
  const name = args.claim;
  if (!name) die("release requires --claim <name>");
  const agent = args.agent || process.env.AGENT_ID || "unknown";
  const busRoot = requireBus();
  const file = path.join(busRoot, "claims.json");
  withLock(busRoot, () => {
    const data = readJson(file, { claims: [] });
    const existing = data.claims.find((c) => c.name === name);
    if (!existing) die(`claim not found: ${name}`);
    if (existing.agent !== agent && !args.force) {
      die(`claim held by ${existing.agent}, you are ${agent}. Use --force to override.`);
    }
    data.claims = data.claims.filter((c) => c.name !== name);
    writeJson(file, data);
    appendInbox(busRoot, {
      id: slugId(agent, "release", name),
      ts: new Date().toISOString(),
      from: agent,
      to: ["all"],
      kind: "release",
      subject: `release ${name}`,
      body: existing.agent !== agent ? `Released ${name} (was held by ${existing.agent})` : `Released ${name}`,
      artifacts: [],
      thread_id: null,
      requires_reply: false,
      responds_to: null,
      resolves: null,
    });
    syncOpenSections(busRoot);
  });
  emit({ ok: true, released: name });
}

/**
 * Move resolved / non-pending messages older than --days to archive.jsonl.
 * Keeps inbox.jsonl small so every command stays cheap. Cursors survive:
 * unreadSince falls back to last_seen_ts when the id is archived.
 */
function cmdCompact(args) {
  const days = Number(args.days || 14);
  if (!(days >= 0)) die("--days must be a non-negative number");
  const busRoot = requireBus();
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  const result = withLock(busRoot, () => {
    const messages = readInbox(busRoot);
    const done = resolvedIds(messages);
    const keep = [];
    const archive = [];
    for (const m of messages) {
      const isPendingReply = m.requires_reply && !done.has(m.id);
      if (isPendingReply || m.ts >= cutoff) keep.push(m);
      else archive.push(m);
    }
    if (archive.length) {
      const archFile = path.join(busRoot, "archive.jsonl");
      fs.appendFileSync(
        archFile,
        archive.map((m) => JSON.stringify(m)).join("\n") + "\n",
        "utf8"
      );
      fs.writeFileSync(
        path.join(busRoot, "inbox.jsonl"),
        keep.length ? keep.map((m) => JSON.stringify(m)).join("\n") + "\n" : "",
        "utf8"
      );
    }
    syncOpenSections(busRoot, keep);
    return { archived: archive.length, kept: keep.length };
  });
  emit({ ok: true, ...result, days });
}

function cmdStatus(args = {}) {
  const busRoot = requireBus();
  const cfg = readConfig(busRoot);
  const v = versionReport(cfg);
  const messages = readInbox(busRoot);
  const pending = pendingMessages(messages);
  const claims = readJson(path.join(busRoot, "claims.json"), { claims: [] }).claims || [];
  const now = Date.now();
  const staleClaims = claims
    .filter((c) => c.since && now - Date.parse(c.since) > STALE_CLAIM_HOURS * 3600000)
    .map((c) => c.name);
  const cursorsDir = path.join(busRoot, "cursors");
  const cursorFiles = fs.existsSync(cursorsDir)
    ? fs.readdirSync(cursorsDir).filter((f) => f.endsWith(".json"))
    : [];
  const unreadByAgent = {};
  for (const f of cursorFiles) {
    const agent = f.replace(/\.json$/, "");
    unreadByAgent[agent] = unreadSince(messages, agent, getCursor(busRoot, agent)).length;
  }
  ensureWorkboard(busRoot);
  const agent = args.agent || process.env.AGENT_ID || null;
  const out = {
    agents_bus: BUS_SEMVER,
    ...v,
    bus: busRoot,
    host: os.hostname(),
    messages: messages.length,
    pending: pending.length,
    claims: claims.length,
    stale_claims: staleClaims,
    unread_by_agent: unreadByAgent,
    open_md: fs.existsSync(path.join(busRoot, "OPEN.md")),
    workboard: boardSummary(busRoot),
  };
  if (agent) {
    out.agent = agent;
    out.my_open_tasks = listTasks(busRoot, { assignee: agent, open: true }).map((t) => ({
      id: t.id,
      status: t.status,
      priority: t.priority,
      title: t.title,
    }));
    out.unread_count = unreadByAgent[agent] ?? unreadSince(messages, agent, getCursor(busRoot, agent)).length;
  }
  emit(out);
}

function cmdView(args) {
  const busRoot = requireBus();
  ensureWorkboard(busRoot);
  materializeLatest(busRoot);
  const root = workboardDir(busRoot);
  const limit = Number(args["inbox-limit"] || args.limit || 80);
  const tasks = [...loadTasksLatest(busRoot).values()];
  const open_count = tasks.filter(
    (t) => t.status !== "done" && t.status !== "cancelled"
  ).length;

  function readLines(file, max) {
    if (!fs.existsSync(file)) return [];
    const rows = fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    return max ? rows.slice(-max) : rows;
  }

  const activity = readLines(path.join(root, "activity.jsonl"), 400);
  const relations = loadRelations(busRoot);
  const messages = readInbox(busRoot)
    .filter((m) => m.task_id)
    .slice(-limit);

  const data = {
    generated_at: new Date().toISOString(),
    cli_version: BUS_SEMVER,
    bus: busRoot,
    project_name: path.basename(path.dirname(busRoot)) || "bus",
    statuses: STATUSES,
    open_count,
    total: tasks.length,
    tasks,
    activity,
    relations,
    messages: messages.map(compactMsg),
    by_status: Object.fromEntries(
      STATUSES.map((s) => [s, tasks.filter((t) => t.status === s).length])
    ),
  };

  const dataPath = path.join(root, "viewer-data.json");
  const htmlPath = path.join(root, "viewer.html");
  writeJson(dataPath, data);
  fs.writeFileSync(htmlPath, buildViewerHtml(data), "utf8");

  // always write (flag --write is default intent for this command)
  emit({
    ok: true,
    agents_bus: BUS_SEMVER,
    viewer_html: htmlPath,
    viewer_data: dataPath,
    open_count,
    total: tasks.length,
    hint: "Open viewer_html in a browser (file://). Read-only — not SoR.",
  });
}

/** Rebuild argv flags for wb after `wb` subcommand. */
function passthroughFlags(args) {
  const out = [];
  for (const [k, v] of Object.entries(args)) {
    if (k === "_" || k === "pretty" || k === "help") continue;
    if (v === true) out.push(`--${k}`);
    else if (Array.isArray(v)) {
      for (const item of v) out.push(`--${k}`, String(item));
    } else if (v !== undefined && v !== null) {
      out.push(`--${k}`, String(v));
    }
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  PRETTY = args.pretty === true;
  const cmd = args._[0];
  if (!cmd || cmd === "help" || args.help) {
    usage();
    return;
  }
  switch (cmd) {
    case "init":
      cmdInit(args);
      break;
    case "sync":
    case "session":
      cmdSync(args);
      break;
    case "me":
      cmdMe(args);
      break;
    case "open":
      cmdOpen();
      break;
    case "pull":
      cmdPull(args);
      break;
    case "post":
      cmdPost(args);
      break;
    case "ack":
      cmdAck(args);
      break;
    case "nack":
      cmdNack(args);
      break;
    case "mark":
      cmdMark(args);
      break;
    case "pending":
      cmdPending(args);
      break;
    case "thread":
      cmdThread(args);
      break;
    case "claim":
      cmdClaim(args);
      break;
    case "release":
      cmdRelease(args);
      break;
    case "compact":
      cmdCompact(args);
      break;
    case "status":
      cmdStatus(args);
      break;
    case "view":
      cmdView(args);
      break;
    case "guard": {
      if (args._[1] !== "install") die("usage: guard install   (adds claim-guard to .git/hooks/pre-commit)");
      emit({ ok: true, ...installClaimGuard(process.cwd()) });
      break;
    }
    case "wb":
    case "workboard": {
      const busRoot = requireBus();
      runWbCommand(busRoot, args._.slice(1).concat(passthroughFlags(args)));
      break;
    }
    default:
      die(`unknown command: ${cmd}\nRun with no args for help.`);
  }
}

main();
