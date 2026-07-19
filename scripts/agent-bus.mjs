#!/usr/bin/env node
/**
 * agent-bus — token-cheap multi-agent coordination CLI.
 * Zero dependencies. Works on Windows / macOS / Linux (Node 18+).
 *
 * Usage:
 *   node scripts/agent-bus.mjs <command> [options]
 *   Or: agent-bus <command> after npm link / PATH install
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const MAX_BODY = 800;
const VALID_KINDS = new Set([
  "fyi",
  "task",
  "request",
  "reply",
  "rfc",
  "decision",
  "ack",
  "blocker",
  "claim",
  "release",
]);

function die(msg, code = 1) {
  console.error(`agent-bus: ${msg}`);
  process.exit(code);
}

function usage() {
  console.log(`agent-bus — multi-agent coordination bus

Commands:
  init [--dir .agent-bus] [--force]   Scaffold bus in current project
  open                                Print OPEN.md + pending replies
  pull --agent <id> [--mark]          Unread messages for agent (default: mark seen)
  post --from <id> --to <id[,id]> --kind <k> --subject <s> [--body <b>]
       [--thread <id>] [--requires-reply] [--responds-to <id>] [--resolves <id>]
       [--artifact <path>]...
  ack --agent <id> --id <msg-id> [--note <text>]
  pending [--agent <id>]              Open requires_reply messages
  claim --agent <id> --claim <name> [--note <text>]
  release --claim <name>
  status                              Short bus health summary

Env:
  AGENT_BUS_DIR   Override bus directory (absolute or relative to cwd)
  AGENT_ID        Default --agent / --from

Find bus: walk parents for .agent-bus/bus.config.json or docs/agent_sync/bus.config.json
`);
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
  return JSON.parse(fs.readFileSync(cfgPath, "utf8"));
}

function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function readJson(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function readInbox(busRoot) {
  const file = path.join(busRoot, "inbox.jsonl");
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, "utf8");
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      try {
        return JSON.parse(line);
      } catch {
        die(`invalid JSONL at line ${i + 1} in ${file}`);
      }
    });
}

function appendInbox(busRoot, msg) {
  const file = path.join(busRoot, "inbox.jsonl");
  fs.appendFileSync(file, JSON.stringify(msg) + "\n", "utf8");
}

function slugId(from, kind, subject) {
  const base = `${from}-${kind}-${subject}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const ts = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  return `${base}-${ts}`;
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
    if (m.kind === "reply" && m.resolves) set.add(m.resolves);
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

function unreadSince(messages, agent, cursor) {
  let start = 0;
  if (cursor?.last_seen_id) {
    const idx = messages.findIndex((m) => m.id === cursor.last_seen_id);
    start = idx >= 0 ? idx + 1 : 0;
  }
  return messages.slice(start).filter((m) => isAddressedTo(m, agent));
}

const PENDING_START = "<!-- agent-bus:pending-start -->";
const PENDING_END = "<!-- agent-bus:pending-end -->";
const CLAIMS_START = "<!-- agent-bus:claims-start -->";
const CLAIMS_END = "<!-- agent-bus:claims-end -->";

function syncOpenSections(busRoot) {
  const openPath = path.join(busRoot, "OPEN.md");
  if (!fs.existsSync(openPath)) return;
  let text = fs.readFileSync(openPath, "utf8");
  const messages = readInbox(busRoot);
  const pending = pendingMessages(messages);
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

  const cfg = readConfig(busRoot);
  cfg.created_at = cfg.created_at || new Date().toISOString();
  cfg.project_root_hint = path.relative(busRoot, process.cwd()) || ".";
  writeJson(path.join(busRoot, "bus.config.json"), cfg);

  console.log(`Initialized agent bus at ${busRoot}`);
  console.log(`Next: set AGENT_ID, then: node ${path.relative(process.cwd(), path.join(SKILL_ROOT, "scripts", "agent-bus.mjs"))} pull --agent <you>`);
}

function copyIfExists(src, dest, force) {
  if (!fs.existsSync(src)) return;
  if (fs.existsSync(dest) && !force) return;
  fs.copyFileSync(src, dest);
}

function cmdOpen() {
  const busRoot = requireBus();
  syncOpenSections(busRoot);
  const openPath = path.join(busRoot, "OPEN.md");
  console.log(fs.readFileSync(openPath, "utf8"));
  const pending = pendingMessages(readInbox(busRoot));
  console.log(`\n---\npending_count: ${pending.length}`);
  console.log(`bus: ${busRoot}`);
}

function cmdPull(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("pull requires --agent or AGENT_ID");
  const busRoot = requireBus();
  syncOpenSections(busRoot);
  const messages = readInbox(busRoot);
  const cursor = getCursor(busRoot, agent);
  const unread = unreadSince(messages, agent, cursor);
  const mark = args.mark !== false && args["no-mark"] !== true;

  const out = {
    agent,
    bus: busRoot,
    last_seen_id: cursor.last_seen_id,
    unread_count: unread.length,
    pending_for_you: pendingMessages(messages, agent).map(compactMsg),
    unread: unread.map(compactMsg),
  };
  console.log(JSON.stringify(out, null, 2));

  if (mark && unread.length) {
    setCursor(busRoot, agent, unread[unread.length - 1]);
  }
}

function compactMsg(m) {
  return {
    id: m.id,
    ts: m.ts,
    from: m.from,
    to: m.to,
    kind: m.kind,
    subject: m.subject,
    body: m.body,
    artifacts: m.artifacts || [],
    thread_id: m.thread_id || null,
    requires_reply: !!m.requires_reply,
    responds_to: m.responds_to || null,
    resolves: m.resolves || null,
  };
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
  const kind = args.kind;
  if (!kind || !VALID_KINDS.has(kind)) {
    die(`post requires --kind one of: ${[...VALID_KINDS].join(", ")}`);
  }
  const subject = args.subject;
  if (!subject) die("post requires --subject");
  let body = args.body || "";
  if (body.length > MAX_BODY) {
    die(`body exceeds ${MAX_BODY} chars (${body.length}). Put detail in a doc and pass --artifact`);
  }
  const artifacts = Array.isArray(args.artifact) ? args.artifact : args.artifact ? [args.artifact] : [];

  const busRoot = requireBus();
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
    requires_reply: !!args["requires-reply"],
    responds_to: args["responds-to"] || null,
    resolves: args.resolves || null,
  };

  const existing = readInbox(busRoot);
  if (existing.some((m) => m.id === msg.id)) die(`duplicate id: ${msg.id}`);

  appendInbox(busRoot, msg);
  syncOpenSections(busRoot);
  console.log(JSON.stringify({ ok: true, message: compactMsg(msg) }, null, 2));
}

function cmdAck(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("ack requires --agent or AGENT_ID");
  const id = args.id;
  if (!id) die("ack requires --id <msg-id>");
  const busRoot = requireBus();
  const messages = readInbox(busRoot);
  const target = messages.find((m) => m.id === id);
  if (!target) die(`message not found: ${id}`);

  const note = args.note || `Ack ${id}`;
  const msg = {
    id: slugId(agent, "ack", id),
    ts: new Date().toISOString(),
    from: agent,
    to: [target.from, "all"],
    kind: "ack",
    subject: `ack: ${target.subject}`,
    body: note.slice(0, MAX_BODY),
    artifacts: [],
    thread_id: target.thread_id || null,
    requires_reply: false,
    responds_to: id,
    resolves: id,
  };
  appendInbox(busRoot, msg);
  syncOpenSections(busRoot);
  setCursor(busRoot, agent, msg);
  console.log(JSON.stringify({ ok: true, resolved: id, message: compactMsg(msg) }, null, 2));
}

function cmdPending(args) {
  const busRoot = requireBus();
  const messages = readInbox(busRoot);
  const agent = args.agent || null;
  const list = pendingMessages(messages, agent).map(compactMsg);
  console.log(JSON.stringify({ bus: busRoot, count: list.length, pending: list }, null, 2));
}

function cmdClaim(args) {
  const agent = args.agent || process.env.AGENT_ID;
  if (!agent) die("claim requires --agent or AGENT_ID");
  const name = args.claim;
  if (!name) die("claim requires --claim <name>");
  const busRoot = requireBus();
  const file = path.join(busRoot, "claims.json");
  const data = readJson(file, { claims: [] });
  const existing = data.claims.find((c) => c.name === name);
  if (existing) die(`claim already held by ${existing.agent}: ${name}`);
  data.claims.push({
    name,
    agent,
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
    body: (args.note || `Claimed ${name}`).slice(0, MAX_BODY),
    artifacts: [],
    thread_id: null,
    requires_reply: false,
    responds_to: null,
    resolves: null,
  });
  syncOpenSections(busRoot);
  console.log(JSON.stringify({ ok: true, claim: name, agent }, null, 2));
}

function cmdRelease(args) {
  const name = args.claim;
  if (!name) die("release requires --claim <name>");
  const agent = args.agent || process.env.AGENT_ID || "unknown";
  const busRoot = requireBus();
  const file = path.join(busRoot, "claims.json");
  const data = readJson(file, { claims: [] });
  const before = data.claims.length;
  data.claims = data.claims.filter((c) => c.name !== name);
  if (data.claims.length === before) die(`claim not found: ${name}`);
  writeJson(file, data);
  appendInbox(busRoot, {
    id: slugId(agent, "release", name),
    ts: new Date().toISOString(),
    from: agent,
    to: ["all"],
    kind: "release",
    subject: `release ${name}`,
    body: `Released ${name}`,
    artifacts: [],
    thread_id: null,
    requires_reply: false,
    responds_to: null,
    resolves: null,
  });
  syncOpenSections(busRoot);
  console.log(JSON.stringify({ ok: true, released: name }, null, 2));
}

function cmdStatus() {
  const busRoot = requireBus();
  const messages = readInbox(busRoot);
  const pending = pendingMessages(messages);
  const claims = readJson(path.join(busRoot, "claims.json"), { claims: [] }).claims || [];
  const cursorsDir = path.join(busRoot, "cursors");
  const cursors = fs.existsSync(cursorsDir)
    ? fs.readdirSync(cursorsDir).filter((f) => f.endsWith(".json"))
    : [];
  console.log(
    JSON.stringify(
      {
        bus: busRoot,
        host: os.hostname(),
        messages: messages.length,
        pending: pending.length,
        claims: claims.length,
        agents_with_cursors: cursors.map((f) => f.replace(/\.json$/, "")),
        open_md: fs.existsSync(path.join(busRoot, "OPEN.md")),
      },
      null,
      2
    )
  );
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (!cmd || cmd === "help" || args.help) {
    usage();
    return;
  }
  switch (cmd) {
    case "init":
      cmdInit(args);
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
    case "pending":
      cmdPending(args);
      break;
    case "claim":
      cmdClaim(args);
      break;
    case "release":
      cmdRelease(args);
      break;
    case "status":
      cmdStatus();
      break;
    default:
      die(`unknown command: ${cmd}\nRun with no args for help.`);
  }
}

main();
