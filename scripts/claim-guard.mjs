#!/usr/bin/env node
/**
 * claim-guard: git pre-commit check for agents-bus.
 *
 * Blocks a commit that stages a file under another agent's warm claim.
 * Reads the same claims.json that `agent-bus claim` / `release` write.
 *
 * A claim blocks only when all of these hold:
 *   - a different agent (or another session of the same agent) holds it;
 *   - it is younger than STALE_CLAIM_HOURS;
 *   - its name looks like a path ("src/", "lib/db.mjs"). Lane labels such as
 *     "billing-refactor" have nothing to match and are skipped.
 * Path claims match by repo-relative prefix.
 *
 * Fails open on every error (no bus, unreadable claims.json, no AGENT_ID,
 * git failure): a broken guard must never wedge `git commit`.
 *
 * Install: agent-bus guard install   (writes .git/hooks/pre-commit)
 * Bypass once: git commit --no-verify
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const STALE_CLAIM_HOURS = 24;

export function normalize(p) {
  return String(p).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

export function looksLikePath(name) {
  return /[\/.]/.test(name);
}

// A claim is mine when my agent holds it. When both sides carry a session id
// and they differ, it is another window of the same agent: still a conflict.
function isMine(claim, self, selfSession) {
  if (claim.agent !== self) return false;
  return !(claim.session && selfSession && claim.session !== selfSession);
}

/** Pure: no fs or git access. Returns [{ path, claim }] for every blocked staged path. */
export function conflictingClaims({
  claims,
  stagedPaths,
  self,
  selfSession = null,
  now = Date.now(),
  staleHours = STALE_CLAIM_HOURS,
}) {
  const staleMs = staleHours * 3600000;
  const staged = stagedPaths.map(normalize);
  const conflicts = [];
  for (const claim of claims || []) {
    if (!claim || !claim.name || !claim.agent) continue;
    if (isMine(claim, self, selfSession)) continue;
    const since = Date.parse(claim.since);
    if (!Number.isFinite(since) || now - since > staleMs) continue; // cold claim
    if (!looksLikePath(claim.name)) continue;
    const prefix = normalize(claim.name);
    for (const s of staged) {
      if (s === prefix || s.startsWith(prefix + "/")) conflicts.push({ path: s, claim });
    }
  }
  return conflicts;
}

/** Bus root lookup that never exits or throws. Same search order as the CLI. */
export function findBusRootSafe(start = process.cwd()) {
  try {
    if (process.env.AGENT_BUS_DIR) {
      const p = path.resolve(start, process.env.AGENT_BUS_DIR);
      return fs.existsSync(path.join(p, "bus.config.json")) ? p : null;
    }
    let dir = path.resolve(start);
    for (;;) {
      for (const rel of [".agent-bus", path.join("docs", "agent_sync")]) {
        const candidate = path.join(dir, rel);
        if (fs.existsSync(path.join(candidate, "bus.config.json"))) return candidate;
      }
      const parent = path.dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
  } catch {
    return null;
  }
}

export function main() {
  try {
    const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--no-renames", "-z"], {
      encoding: "utf8",
    })
      .split("\0")
      .filter(Boolean);
    if (!staged.length) return 0;

    const self = process.env.AGENT_ID;
    if (!self) return 0; // cannot tell self from others: never block

    const busRoot = findBusRootSafe();
    if (!busRoot) return 0;
    const claimsPath = path.join(busRoot, "claims.json");
    if (!fs.existsSync(claimsPath)) return 0;
    const data = JSON.parse(fs.readFileSync(claimsPath, "utf8"));

    const conflicts = conflictingClaims({
      claims: data.claims || [],
      stagedPaths: staged,
      self,
      selfSession: process.env.AGENT_SESSION || null,
    });
    if (!conflicts.length) return 0;

    process.stderr.write("\nagent-bus claim-guard: commit blocked, staged files are claimed by other agents:\n");
    for (const c of conflicts) {
      const who = c.claim.agent === self ? `another session of ${self} (${c.claim.session})` : c.claim.agent;
      process.stderr.write(`  - ${c.path}  (claimed by ${who}${c.claim.note ? ": " + c.claim.note : ""})\n`);
    }
    process.stderr.write(
      `Coordinate with the holder or wait. A claim goes cold after ${STALE_CLAIM_HOURS}h.\n` +
        "Bypass once: git commit --no-verify\n\n"
    );
    return 1;
  } catch (e) {
    process.stderr.write(`agent-bus claim-guard: skipped (${e.code || e.message})\n`);
    return 0;
  }
}

const HOOK_MARK = "# agent-bus claim-guard";

/** Writes or extends .git/hooks/pre-commit so it runs this guard. Idempotent. */
export function installHook(repoDir = process.cwd()) {
  const hooksDir = execFileSync("git", ["rev-parse", "--git-path", "hooks"], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
  const dir = path.resolve(repoDir, hooksDir);
  fs.mkdirSync(dir, { recursive: true });
  const hook = path.join(dir, "pre-commit");
  const guard = normalize(fileURLToPath(import.meta.url));
  const line = `${HOOK_MARK}\nnode "${guard}" || exit 1\n`;
  let text = fs.existsSync(hook) ? fs.readFileSync(hook, "utf8") : "#!/bin/sh\n";
  if (text.includes(HOOK_MARK)) return { hook, installed: false, already: true };
  if (!text.endsWith("\n")) text += "\n";
  fs.writeFileSync(hook, text + line);
  try {
    fs.chmodSync(hook, 0o755);
  } catch {
    /* Windows: git for Windows runs hooks without the mode bit */
  }
  return { hook, installed: true, already: false };
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invoked && path.resolve(fileURLToPath(import.meta.url)) === invoked) {
  process.exit(main());
}
