/**
 * Minimal self-test for agents-bus v2.1 ship gate (A+B).
 * Run from skill/repo root: node scripts/test-v21.mjs
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(__dirname, "agent-bus.mjs");

function run(args, env = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    cwd: process.cwd(),
  });
  return r;
}

function parseLastJson(stdout) {
  const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
  // Prefer last parseable object
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(lines[i]);
    } catch {
      /* try multi-line pretty? */
    }
  }
  // full stdout pretty JSON
  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error("no JSON in output:\n" + stdout.slice(0, 500));
  }
}

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agent-bus-v21-"));
const bus = path.join(tmp, ".agent-bus");
process.chdir(tmp);

const env = { AGENT_BUS_DIR: bus, AGENT_ID: "cursor" };

let r = run(["init", "--dir", ".agent-bus"], env);
assert(r.status === 0, "init: " + r.stderr);

// Override bus config with matching semver
const cfgPath = path.join(bus, "bus.config.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
cfg.semver = "2.1.1";
cfg.version = 2;
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

// Create task
r = run(
  [
    "wb",
    "create",
    "--project",
    "ops-meta",
    "--title",
    "v21 test",
    "--assignee",
    "cursor",
    "--status",
    "todo",
  ],
  env
);
assert(r.status === 0, "wb create: " + r.stderr + r.stdout);
const created = parseLastJson(r.stdout);
const taskId = created.task.id;

// status flip then noop
r = run(["wb", "status", taskId, "in_progress"], env);
assert(r.status === 0, "wb status1: " + r.stderr);
assert(!parseLastJson(r.stdout).noop, "first status should not noop");

const act1 = fs.readFileSync(path.join(bus, "workboard", "activity.jsonl"), "utf8").trim().split(/\n/).length;

r = run(["wb", "status", taskId, "in_progress"], env);
assert(r.status === 0, "wb status noop: " + r.stderr);
const st = parseLastJson(r.stdout);
assert(st.noop === true, "expected noop true");
const act2 = fs.readFileSync(path.join(bus, "workboard", "activity.jsonl"), "utf8").trim().split(/\n/).length;
assert(act2 === act1, `activity grew on noop (${act1}→${act2})`);

// idempotent post
r = run(
  [
    "post",
    "--from",
    "cursor",
    "--to",
    "codex",
    "--kind",
    "fyi",
    "--subject",
    "hello",
    "--body",
    "body1",
    "--idempotent-key",
    "k1",
  ],
  env
);
assert(r.status === 0, "post1: " + r.stderr);
const p1 = parseLastJson(r.stdout);
assert(!p1.duplicate, "first post not duplicate");

r = run(
  [
    "post",
    "--from",
    "cursor",
    "--to",
    "codex",
    "--kind",
    "fyi",
    "--subject",
    "hello",
    "--body",
    "body1",
    "--idempotent-key",
    "k1",
  ],
  env
);
assert(r.status === 0, "post dup: " + r.stderr);
const p2 = parseLastJson(r.stdout);
assert(p2.duplicate === true, "expected duplicate");
assert(p2.message.id === p1.message.id, "same message id");

// conflict different body
r = run(
  [
    "post",
    "--from",
    "cursor",
    "--to",
    "codex",
    "--kind",
    "fyi",
    "--subject",
    "hello",
    "--body",
    "DIFFERENT",
    "--idempotent-key",
    "k1",
  ],
  env
);
assert(r.status !== 0, "expected conflict nonzero");
assert(/conflict/i.test(r.stderr) || /conflict/i.test(r.stdout), "conflict msg");

// requires_reply + nack
r = run(
  [
    "post",
    "--from",
    "codex",
    "--to",
    "cursor",
    "--kind",
    "request",
    "--requires-reply",
    "--subject",
    "need help",
    "--body",
    "please",
    "--task-id",
    taskId,
  ],
  env
);
const req = parseLastJson(r.stdout);
const reqId = req.message.id;

r = run(["nack", "--agent", "cursor", "--id", reqId, "--note", "blocked: no secret"], env);
assert(r.status === 0, "nack: " + r.stderr);
const nk = parseLastJson(r.stdout);
assert(nk.nack === true, "nack flag");
assert(nk.resolved === reqId, "resolved id");

// pending should be empty for this
r = run(["pending", "--agent", "cursor"], env);
const pend = parseLastJson(r.stdout);
assert(
  !pend.pending?.some((m) => m.id === reqId),
  "request still pending after nack"
);

// sync --no-mark does not advance if we set cursor first carefully
r = run(["sync", "--agent", "cursor", "--no-mark", "--pretty"], env);
// pretty multi-line
let syncOut;
try {
  syncOut = JSON.parse(r.stdout);
} catch {
  syncOut = parseLastJson(r.stdout);
}
assert(syncOut.cli_version === "2.1.1", "cli_version");
assert(Array.isArray(syncOut.protocol), "protocol array");
assert(syncOut.open_excerpt !== undefined, "open_excerpt");

// view generates HTML + data (v2.1.1)
r = run(["view"], env);
assert(r.status === 0, "view: " + r.stderr);
const vw = parseLastJson(r.stdout);
assert(vw.ok === true && vw.viewer_html, "viewer_html path");
assert(fs.existsSync(vw.viewer_html), "viewer.html exists");
assert(fs.existsSync(vw.viewer_data), "viewer-data.json exists");
const html = fs.readFileSync(vw.viewer_html, "utf8");
assert(html.includes("agents-bus"), "html branding");
assert(html.includes(taskId), "html embeds task id");

// MCP initialize framing (stdio one-shot)
const mcp = path.join(__dirname, "mcp-server.mjs");
const mcpBody = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  },
});
const mcpFrame = `Content-Length: ${Buffer.byteLength(mcpBody)}\r\n\r\n${mcpBody}`;
const mcpR = spawnSync(process.execPath, [mcp], {
  encoding: "utf8",
  input: mcpFrame,
  env: { ...process.env, ...env },
  timeout: 8000,
});
assert(
  /agents-bus|protocolVersion|serverInfo/i.test(mcpR.stdout + mcpR.stderr),
  "mcp init response: " + (mcpR.stdout || mcpR.stderr).slice(0, 200)
);

console.log("OK agents-bus v2.1.1 tests passed at", tmp);
