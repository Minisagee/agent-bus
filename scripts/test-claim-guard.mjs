/**
 * claim-guard tests: pure conflict rules + a real git repo with the hook installed.
 * Run from repo root: node scripts/test-claim-guard.mjs
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { conflictingClaims, STALE_CLAIM_HOURS } from "./claim-guard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(__dirname, "agent-bus.mjs");

let failed = 0;
function check(cond, msg) {
  if (cond) return;
  failed++;
  console.error("FAIL:", msg);
}

// ---- pure rules ----
const now = Date.parse("2026-12-06T12:00:00Z");
const fresh = new Date(now - 3600000).toISOString();
const cold = new Date(now - (STALE_CLAIM_HOURS + 1) * 3600000).toISOString();
const claims = [
  { name: "src/db", agent: "cursor", since: fresh },
  { name: "README.md", agent: "codex", since: cold },
  { name: "billing-refactor", agent: "gemini", since: fresh },
  { name: "lib/own.mjs", agent: "claude", since: fresh },
  { name: "lib/other-window.mjs", agent: "claude", session: "s2", since: fresh },
];
const hits = (staged, extra = {}) =>
  conflictingClaims({ claims, stagedPaths: staged, self: "claude", now, ...extra }).map((c) => c.path);

check(hits(["src/db/pool.mjs"]).join() === "src/db/pool.mjs", "prefix claim blocks file inside it");
check(hits(["src/dbx.mjs"]).length === 0, "prefix must stop at a path boundary");
check(hits(["README.md"]).length === 0, "cold claim does not block");
check(hits(["billing-refactor"]).length === 0, "lane label is not a path");
check(hits(["lib/own.mjs"]).length === 0, "own claim does not block");
check(hits(["lib/other-window.mjs"], { selfSession: "s1" }).length === 1, "other session of same agent blocks");
check(hits(["lib/other-window.mjs"], { selfSession: "s2" }).length === 0, "same session does not block");
check(hits(["src\\db\\pool.mjs"]).length === 1, "windows separators normalized");

// ---- end to end: init bus, claim, install hook, commit ----
const git = spawnSync("git", ["--version"], { encoding: "utf8" });
if (git.status !== 0) {
  console.log("skip e2e: git not found");
} else {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agent-bus-guard-"));
  const sh = (cmd, args, env = {}) =>
    spawnSync(cmd, args, { cwd: tmp, encoding: "utf8", env: { ...process.env, ...env } });
  const bus = (args, env) => sh(process.execPath, [CLI, ...args], env);

  sh("git", ["init", "-q"]);
  sh("git", ["config", "user.email", "test@example.invalid"]);
  sh("git", ["config", "user.name", "test"]);
  sh("git", ["config", "commit.gpgsign", "false"]);
  check(bus(["init", "--dir", ".agent-bus"]).status === 0, "init");
  check(bus(["claim", "--agent", "cursor", "--claim", "src/"]).status === 0, "claim src/");

  const inst = bus(["guard", "install"]);
  check(inst.status === 0 && /"installed":true/.test(inst.stdout), "guard install: " + inst.stderr);
  check(/"already":true/.test(bus(["guard", "install"]).stdout), "guard install is idempotent");

  fs.mkdirSync(path.join(tmp, "src"));
  fs.writeFileSync(path.join(tmp, "src", "a.txt"), "x\n");
  sh("git", ["add", "src/a.txt"]);
  const blocked = sh("git", ["commit", "-q", "-m", "blocked"], { AGENT_ID: "claude" });
  check(blocked.status !== 0 && /claimed by cursor/.test(blocked.stderr), "commit by other agent blocked");

  const owner = sh("git", ["commit", "-q", "-m", "owner"], { AGENT_ID: "cursor" });
  check(owner.status === 0, "claim holder can commit: " + owner.stderr);

  fs.writeFileSync(path.join(tmp, "free.txt"), "y\n");
  sh("git", ["add", "free.txt"]);
  const free = sh("git", ["commit", "-q", "-m", "free"], { AGENT_ID: "claude" });
  check(free.status === 0, "unclaimed file commits: " + free.stderr);
}

if (failed) {
  console.error(`${failed} claim-guard check(s) failed`);
  process.exit(1);
}
console.log("OK claim-guard tests passed");
