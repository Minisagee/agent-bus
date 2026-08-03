/**
 * workboard — agent-bus v2.0 task board (JSONL, zero deps).
 * Standalone: node workboard.mjs <cmd>
 * Via agent-bus: node agent-bus.mjs wb <cmd>
 */

import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

export const STATUSES = [
  "backlog",
  "todo",
  "in_progress",
  "blocked",
  "review",
  "live_proof",
  "done",
  "cancelled",
];

export const FINAL_STATUSES = new Set(["done", "cancelled"]);
export const RELATION_TYPES = new Set(["blocks", "subtask", "related"]);
export const PRIORITIES = new Set([
  "no-priority",
  "low",
  "medium",
  "high",
  "urgent",
]);

export const TASK_ID_RE = /TASK-[a-z0-9]+(?:-[a-z0-9]+)*-\d+/i;

const MAX_COMMENT = 400;

const PRIORITY_RANK = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  "no-priority": 4,
};

export function die(msg, code = 1) {
  console.error(`workboard: ${msg}`);
  process.exit(code);
}

function nowIso() {
  return new Date().toISOString();
}

function shortId(prefix) {
  return `${prefix}-${randomBytes(4).toString("hex")}`;
}

function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function readJson(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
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

function appendJsonl(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + "\n", "utf8");
}

export function workboardDir(busRoot) {
  return path.join(busRoot, "workboard");
}

export function ensureWorkboard(busRoot) {
  const root = workboardDir(busRoot);
  fs.mkdirSync(root, { recursive: true });
  const projectsPath = path.join(root, "projects.json");
  if (!fs.existsSync(projectsPath)) {
    writeJson(projectsPath, {
      version: 2,
      projects: {
        subnotice: {
          name: "Subnotice / uk-subscription-guard",
          requires_live_proof: true,
        },
        "packaging-epr": {
          name: "Packaging EPR",
          requires_live_proof: true,
        },
        "minisage-ai": {
          name: "MiniSage AI reception",
          requires_live_proof: true,
        },
        "ops-meta": {
          name: "Meta ops (bus, docs, process)",
          requires_live_proof: false,
        },
        business: {
          name: "Business / GTM / founder",
          requires_live_proof: false,
        },
      },
    });
  }
  const countersPath = path.join(root, "counters.json");
  if (!fs.existsSync(countersPath)) {
    writeJson(countersPath, { counters: {} });
  }
  for (const f of ["tasks.jsonl", "activity.jsonl", "relations.jsonl"]) {
    const p = path.join(root, f);
    if (!fs.existsSync(p)) fs.writeFileSync(p, "", "utf8");
  }
  return root;
}

export function loadProjects(busRoot) {
  ensureWorkboard(busRoot);
  return readJson(path.join(workboardDir(busRoot), "projects.json"), {
    projects: {},
  });
}

function claimNumber(busRoot, project) {
  const root = ensureWorkboard(busRoot);
  const countersPath = path.join(root, "counters.json");
  const data = readJson(countersPath, { counters: {} });
  data.counters = data.counters || {};
  data.counters[project] = (data.counters[project] || 0) + 1;
  writeJson(countersPath, data);
  return data.counters[project];
}

/** Latest event per task id (append-only log, last write wins). */
export function loadTasksLatest(busRoot) {
  const root = ensureWorkboard(busRoot);
  const map = new Map();
  for (const row of readJsonl(path.join(root, "tasks.jsonl"))) {
    if (row?.id) map.set(row.id, row);
  }
  return map;
}

export function materializeLatest(busRoot) {
  const root = ensureWorkboard(busRoot);
  const tasks = [...loadTasksLatest(busRoot).values()].sort((a, b) => {
    if (a.project !== b.project) return a.project.localeCompare(b.project);
    return (a.number || 0) - (b.number || 0);
  });
  const open = tasks.filter((t) => !FINAL_STATUSES.has(t.status));
  const payload = {
    version: 2,
    updated_at: nowIso(),
    open_count: open.length,
    total: tasks.length,
    by_status: Object.fromEntries(
      STATUSES.map((s) => [s, tasks.filter((t) => t.status === s).length])
    ),
    tasks,
  };
  writeJson(path.join(root, "tasks.latest.json"), payload);
  return payload;
}

function projectMeta(busRoot, project) {
  const { projects } = loadProjects(busRoot);
  return projects[project] || null;
}

function validateStatus(status) {
  if (!STATUSES.includes(status)) {
    die(`invalid status "${status}". one of: ${STATUSES.join(", ")}`);
  }
}

function requiresLiveProof(busRoot, task) {
  const meta = projectMeta(busRoot, task.project);
  return meta?.requires_live_proof === true;
}

function evidenceOk(task) {
  return Array.isArray(task.evidence) && task.evidence.length > 0;
}

function appendActivity(busRoot, entry) {
  const root = ensureWorkboard(busRoot);
  const row = {
    id: shortId("act"),
    ts: nowIso(),
    ...entry,
  };
  appendJsonl(path.join(root, "activity.jsonl"), row);
  return row;
}

function writeTaskEvent(busRoot, task) {
  const root = ensureWorkboard(busRoot);
  const row = { ...task, updated_at: nowIso() };
  appendJsonl(path.join(root, "tasks.jsonl"), row);
  materializeLatest(busRoot);
  return row;
}

export function extractTaskId(text) {
  if (!text) return null;
  const m = String(text).match(TASK_ID_RE);
  return m ? normalizeTaskId(m[0]) : null;
}

/** Normalize to TASK-{project}-{n} */
export function normalizeTaskId(raw) {
  if (!raw) return null;
  const m = String(raw).match(/^TASK-([a-z0-9]+(?:-[a-z0-9]+)*)-(\d+)$/i);
  if (!m) return null;
  return `TASK-${m[1].toLowerCase()}-${m[2]}`;
}

export function createTask(busRoot, opts) {
  const project = (opts.project || "").toLowerCase().trim();
  if (!project) die("create requires --project <slug>");
  if (!projectMeta(busRoot, project) && !opts.allowUnknownProject) {
    const known = Object.keys(loadProjects(busRoot).projects || {}).join(", ");
    die(
      `unknown project "${project}". known: ${known} (or --allow-unknown-project)`
    );
  }
  const title = (opts.title || "").trim();
  if (!title) die("create requires --title");
  const status = opts.status || "todo";
  validateStatus(status);
  const priority = opts.priority || "medium";
  if (!PRIORITIES.has(priority)) {
    die(`invalid priority. one of: ${[...PRIORITIES].join(", ")}`);
  }
  const number = claimNumber(busRoot, project);
  const id = `TASK-${project}-${number}`;
  const now = nowIso();
  const task = {
    id,
    project,
    number,
    title,
    status,
    priority,
    assignee: opts.assignee || null,
    thread_id: opts.thread || null,
    artifacts: opts.artifacts || [],
    evidence: opts.evidence || [],
    created_at: now,
    updated_at: now,
    created_by: opts.actor || process.env.AGENT_ID || "unknown",
  };
  writeTaskEvent(busRoot, task);
  appendActivity(busRoot, {
    task_id: id,
    actor: task.created_by,
    kind: "created",
    body: `Created: ${title}`.slice(0, MAX_COMMENT),
    to_status: status,
  });
  return task;
}

export function getTask(busRoot, id) {
  const nid = normalizeTaskId(id) || extractTaskId(id);
  if (!nid) die(`invalid task id: ${id}`);
  const task = loadTasksLatest(busRoot).get(nid);
  if (!task) die(`task not found: ${nid}`);
  return task;
}

export function updateTask(busRoot, id, patch, actor) {
  const prev = getTask(busRoot, id);
  const next = {
    ...prev,
    ...patch,
    id: prev.id,
    project: prev.project,
    number: prev.number,
    created_at: prev.created_at,
    updated_at: nowIso(),
  };
  // strip internal note from stored task
  delete next.note;
  if (patch.status !== undefined) validateStatus(patch.status);
  if (patch.priority !== undefined && !PRIORITIES.has(patch.priority)) {
    die(`invalid priority`);
  }
  if (patch.status && requiresLiveProof(busRoot, next)) {
    if (
      (patch.status === "live_proof" || patch.status === "done") &&
      !evidenceOk(next)
    ) {
      die(
        `${next.id}: cannot set status=${patch.status} without evidence path(s). Use: wb evidence ${next.id} <path>`
      );
    }
  }
  writeTaskEvent(busRoot, next);
  if (patch.status && patch.status !== prev.status) {
    appendActivity(busRoot, {
      task_id: next.id,
      actor: actor || process.env.AGENT_ID || "unknown",
      kind: "status_change",
      from_status: prev.status,
      to_status: patch.status,
      body: (patch.note || `${prev.status} → ${patch.status}`).slice(
        0,
        MAX_COMMENT
      ),
    });
  } else if (Object.keys(patch).filter((k) => k !== "note").length) {
    appendActivity(busRoot, {
      task_id: next.id,
      actor: actor || process.env.AGENT_ID || "unknown",
      kind: "update",
      body: (patch.note || `updated: ${Object.keys(patch).join(", ")}`).slice(
        0,
        MAX_COMMENT
      ),
    });
  }
  return next;
}

export function setStatus(busRoot, id, status, actor, note) {
  const prev = getTask(busRoot, id);
  validateStatus(status);
  if (prev.status === status) {
    return { ...prev, noop: true };
  }
  return updateTask(busRoot, id, { status, note }, actor);
}

export function addEvidence(busRoot, id, evidencePath, actor) {
  const prev = getTask(busRoot, id);
  const evidence = [...(prev.evidence || [])];
  if (!evidence.includes(evidencePath)) evidence.push(evidencePath);
  const next = writeTaskEvent(busRoot, {
    ...prev,
    evidence,
    updated_at: nowIso(),
  });
  appendActivity(busRoot, {
    task_id: next.id,
    actor: actor || process.env.AGENT_ID || "unknown",
    kind: "evidence",
    body: evidencePath.slice(0, MAX_COMMENT),
    refs: [evidencePath],
  });
  materializeLatest(busRoot);
  return next;
}

export function comment(busRoot, id, body, actor) {
  const task = getTask(busRoot, id);
  const text = String(body || "").trim();
  if (!text) die("comment requires body");
  if (text.length > MAX_COMMENT) {
    die(`comment max ${MAX_COMMENT} chars; put long text in a doc`);
  }
  const row = appendActivity(busRoot, {
    task_id: task.id,
    actor: actor || process.env.AGENT_ID || "unknown",
    kind: "comment",
    body: text,
  });
  return { task, activity: row };
}

export function relate(busRoot, source, type, target, actor) {
  if (!RELATION_TYPES.has(type)) {
    die(`relation type must be: ${[...RELATION_TYPES].join(", ")}`);
  }
  const s = getTask(busRoot, source);
  const t = getTask(busRoot, target);
  const root = ensureWorkboard(busRoot);
  const row = {
    id: shortId("rel"),
    source: s.id,
    target: t.id,
    type,
    ts: nowIso(),
    actor: actor || process.env.AGENT_ID || "unknown",
  };
  appendJsonl(path.join(root, "relations.jsonl"), row);
  appendActivity(busRoot, {
    task_id: s.id,
    actor: row.actor,
    kind: "relation",
    body: `${type} → ${t.id}`,
    refs: [t.id],
  });
  appendActivity(busRoot, {
    task_id: t.id,
    actor: row.actor,
    kind: "relation",
    body: `${type} ← ${s.id}`,
    refs: [s.id],
  });
  return row;
}

export function loadRelations(busRoot, taskId = null) {
  const root = ensureWorkboard(busRoot);
  let rels = readJsonl(path.join(root, "relations.jsonl"));
  if (taskId) {
    const id = normalizeTaskId(taskId) || taskId;
    rels = rels.filter((r) => r.source === id || r.target === id);
  }
  return rels;
}

export function listTasks(busRoot, filters = {}) {
  let tasks = [...loadTasksLatest(busRoot).values()];
  if (filters.status) {
    const want = filters.status.split(",").map((s) => s.trim());
    tasks = tasks.filter((t) => want.includes(t.status));
  }
  if (filters.project) {
    tasks = tasks.filter((t) => t.project === filters.project);
  }
  if (filters.assignee) {
    tasks = tasks.filter((t) => t.assignee === filters.assignee);
  }
  if (filters.open) {
    tasks = tasks.filter((t) => !FINAL_STATUSES.has(t.status));
  }
  tasks.sort((a, b) => {
    const pa = PRIORITY_RANK[a.priority] ?? 3;
    const pb = PRIORITY_RANK[b.priority] ?? 3;
    if (pa !== pb) return pa - pb;
    return (a.id || "").localeCompare(b.id || "");
  });
  return tasks;
}

export function claimNext(busRoot, project, agent) {
  if (!agent) die("claim-next requires --agent or AGENT_ID");
  const tasks = listTasks(busRoot, {
    project: project || undefined,
    open: true,
  }).filter(
    (t) =>
      (t.status === "todo" || t.status === "backlog") &&
      (!t.assignee || t.assignee === agent)
  );
  if (!tasks.length) die("no todo/backlog task available to claim");
  const pick = tasks[0];
  return updateTask(
    busRoot,
    pick.id,
    { status: "in_progress", assignee: agent, note: `claimed by ${agent}` },
    agent
  );
}

export function boardSummary(busRoot) {
  const mat = materializeLatest(busRoot);
  const byAssignee = {};
  for (const t of mat.tasks) {
    if (FINAL_STATUSES.has(t.status)) continue;
    const a = t.assignee || "unassigned";
    byAssignee[a] = (byAssignee[a] || 0) + 1;
  }
  return {
    workboard: workboardDir(busRoot),
    open_count: mat.open_count,
    total: mat.total,
    by_status: mat.by_status,
    by_assignee_open: byAssignee,
  };
}

export function activityFor(busRoot, taskId, limit = 20) {
  const id = normalizeTaskId(taskId) || getTask(busRoot, taskId).id;
  const root = ensureWorkboard(busRoot);
  const all = readJsonl(path.join(root, "activity.jsonl")).filter(
    (a) => a.task_id === id
  );
  return all.slice(-limit);
}

export function parseWbArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        args[key] = true;
      } else {
        if (key === "artifact" || key === "evidence") {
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

export function wbUsage() {
  return `agent-bus v2 workboard (wb)

Commands:
  wb init                              Ensure workboard dirs/files
  wb create --project <slug> --title <t> [--status] [--priority] [--assignee]
           [--thread] [--artifact path]...
  wb list [--status s[,s]] [--project p] [--assignee a] [--open]
  wb get <TASK-id>
  wb status <TASK-id> <column> [--note text]
  wb assign <TASK-id> <agent>
  wb comment <TASK-id> <text>
  wb evidence <TASK-id> <path>
  wb relate <source> <blocks|subtask|related> <target>
  wb relations [TASK-id]
  wb activity <TASK-id> [--limit n]
  wb claim-next [--project p] --agent <id>
  wb summary
  wb materialize                       Rewrite tasks.latest.json

Statuses: ${STATUSES.join(" | ")}
Id format: TASK-{project}-{n}  e.g. TASK-subnotice-1
`;
}

export function runWbCommand(busRoot, argv) {
  const args = parseWbArgs(argv);
  const cmd = args._[0];
  if (!cmd || cmd === "help") {
    console.log(wbUsage());
    return;
  }

  const actor = args.agent || process.env.AGENT_ID || "unknown";

  switch (cmd) {
    case "init": {
      const root = ensureWorkboard(busRoot);
      materializeLatest(busRoot);
      console.log(JSON.stringify({ ok: true, workboard: root }, null, 2));
      break;
    }
    case "create": {
      const arts = Array.isArray(args.artifact)
        ? args.artifact
        : args.artifact
          ? [args.artifact]
          : [];
      const task = createTask(busRoot, {
        project: args.project,
        title: args.title,
        status: args.status,
        priority: args.priority,
        assignee: args.assignee,
        thread: args.thread,
        artifacts: arts,
        actor,
        allowUnknownProject: !!args["allow-unknown-project"],
      });
      console.log(JSON.stringify({ ok: true, task }, null, 2));
      break;
    }
    case "list": {
      const tasks = listTasks(busRoot, {
        status: args.status,
        project: args.project,
        assignee: args.assignee,
        open: !!args.open,
      });
      console.log(JSON.stringify({ count: tasks.length, tasks }, null, 2));
      break;
    }
    case "get": {
      const id = args._[1];
      if (!id) die("get requires TASK-id");
      const task = getTask(busRoot, id);
      const relations = loadRelations(busRoot, task.id);
      const activity = activityFor(busRoot, task.id, 10);
      console.log(JSON.stringify({ task, relations, activity }, null, 2));
      break;
    }
    case "status": {
      const id = args._[1];
      const status = args._[2] || args.to;
      if (!id || !status) die("status requires <TASK-id> <column>");
      const task = setStatus(busRoot, id, status, actor, args.note);
      console.log(
        JSON.stringify(
          {
            ok: true,
            ...(task.noop ? { noop: true } : {}),
            task: task.noop
              ? (({ noop, ...rest }) => rest)(task)
              : task,
          },
          null,
          2
        )
      );
      break;
    }
    case "assign": {
      const id = args._[1];
      const assignee = args._[2];
      if (!id || !assignee) die("assign requires <TASK-id> <agent>");
      const task = updateTask(
        busRoot,
        id,
        { assignee, note: `assignee=${assignee}` },
        actor
      );
      console.log(JSON.stringify({ ok: true, task }, null, 2));
      break;
    }
    case "comment": {
      const id = args._[1];
      const body = args._.slice(2).join(" ") || args.body;
      if (!id || !body) die("comment requires <TASK-id> <text>");
      const out = comment(busRoot, id, body, actor);
      console.log(JSON.stringify({ ok: true, ...out }, null, 2));
      break;
    }
    case "evidence": {
      const id = args._[1];
      const p = args._[2];
      if (!id || !p) die("evidence requires <TASK-id> <path>");
      const task = addEvidence(busRoot, id, p, actor);
      console.log(JSON.stringify({ ok: true, task }, null, 2));
      break;
    }
    case "relate": {
      const source = args._[1];
      const type = args._[2];
      const target = args._[3];
      if (!source || !type || !target) {
        die("relate requires <source> <blocks|subtask|related> <target>");
      }
      const row = relate(busRoot, source, type, target, actor);
      console.log(JSON.stringify({ ok: true, relation: row }, null, 2));
      break;
    }
    case "relations": {
      const id = args._[1];
      const rels = loadRelations(busRoot, id || null);
      console.log(
        JSON.stringify({ count: rels.length, relations: rels }, null, 2)
      );
      break;
    }
    case "activity": {
      const id = args._[1];
      if (!id) die("activity requires TASK-id");
      const limit = Number(args.limit || 20);
      console.log(
        JSON.stringify(
          {
            task_id: normalizeTaskId(id) || id,
            activity: activityFor(busRoot, id, limit),
          },
          null,
          2
        )
      );
      break;
    }
    case "claim-next": {
      const task = claimNext(
        busRoot,
        args.project,
        args.agent || process.env.AGENT_ID
      );
      console.log(JSON.stringify({ ok: true, task }, null, 2));
      break;
    }
    case "summary": {
      console.log(JSON.stringify(boardSummary(busRoot), null, 2));
      break;
    }
    case "materialize": {
      const mat = materializeLatest(busRoot);
      console.log(
        JSON.stringify(
          {
            ok: true,
            open_count: mat.open_count,
            total: mat.total,
            path: path.join(workboardDir(busRoot), "tasks.latest.json"),
          },
          null,
          2
        )
      );
      break;
    }
    default:
      die(`unknown wb command: ${cmd}\n${wbUsage()}`);
  }
}

function findBusRoot(start = process.cwd()) {
  if (process.env.AGENT_BUS_DIR) {
    return path.resolve(process.cwd(), process.env.AGENT_BUS_DIR);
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

const thisFile = fileURLToPath(import.meta.url);
const invokedAsMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(thisFile);

if (invokedAsMain) {
  const root = findBusRoot();
  if (!root) die("no bus found (docs/agent_sync/bus.config.json)");
  runWbCommand(root, process.argv.slice(2));
}
