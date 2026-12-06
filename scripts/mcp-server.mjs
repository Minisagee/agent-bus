#!/usr/bin/env node
/**
 * agents-bus MCP (stdio) — thin wrapper over the same CLI.
 * Zero deps. Transport: MCP JSON-RPC with Content-Length framing.
 *
 * Cursor mcp.json example:
 * {
 *   "mcpServers": {
 *     "agent-bus": {
 *       "command": "node",
 *       "args": ["C:/Users/you/.claude/skills/agent-bus/scripts/mcp-server.mjs"],
 *       "env": { "AGENT_ID": "cursor", "AGENT_BUS_DIR": "" }
 *     }
 *   }
 * }
 *
 * Walks parents for bus.config.json unless AGENT_BUS_DIR is set.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(__dirname, "agent-bus.mjs");
const SERVER_NAME = "agents-bus";
const SERVER_VERSION = "2.2.0";

const PROTOCOL_VERSION = "2024-11-05";

function findBusRoot(start = process.cwd()) {
  if (process.env.AGENT_BUS_DIR) {
    const p = path.resolve(process.cwd(), process.env.AGENT_BUS_DIR);
    if (fs.existsSync(path.join(p, "bus.config.json"))) return p;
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

function runCli(argv) {
  const env = { ...process.env };
  const bus = findBusRoot();
  if (bus && !env.AGENT_BUS_DIR) env.AGENT_BUS_DIR = bus;
  const r = spawnSync(process.execPath, [CLI, ...argv], {
    encoding: "utf8",
    env,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (r.error) {
    return { ok: false, error: r.error.message, stderr: "", stdout: "" };
  }
  const stdout = (r.stdout || "").trim();
  const stderr = (r.stderr || "").trim();
  let json = null;
  // last non-empty line often is the payload (compact mode)
  const lines = stdout.split(/\r?\n/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      json = JSON.parse(lines[i]);
      break;
    } catch {
      /* continue */
    }
  }
  if (!json && stdout) {
    try {
      json = JSON.parse(stdout);
    } catch {
      /* text */
    }
  }
  if (r.status !== 0) {
    return {
      ok: false,
      error: stderr || (json && json.error) || `exit ${r.status}`,
      stderr,
      stdout,
      json,
    };
  }
  return { ok: true, json, stdout, stderr };
}

function textResult(data) {
  const text =
    typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return {
    content: [{ type: "text", text }],
  };
}

function errorResult(msg) {
  return {
    content: [{ type: "text", text: `Error: ${msg}` }],
    isError: true,
  };
}

/** @type {Record<string, { description: string, inputSchema: object, run: (a: any) => any }>} */
const TOOLS = {
  bus_sync: {
    description:
      "Session starter: unread, pending, my_open_tasks, workboard summary, version check. Prefer once per session. Use no_mark=true for crash-safe then bus_mark later.",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string", description: "Harness id (default AGENT_ID)" },
        no_mark: { type: "boolean", description: "Do not advance cursor" },
        strict_version: { type: "boolean" },
      },
    },
    run(a) {
      const args = ["sync"];
      if (a.agent) args.push("--agent", a.agent);
      if (a.no_mark) args.push("--no-mark");
      if (a.strict_version) args.push("--strict-version");
      return runCli(args);
    },
  },
  bus_post: {
    description:
      "Post short bus message (body ≤800). Use task_id when about a TASK. Prefer kind fyi|task|request|reply|rfc|decision|blocker.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string" },
        to: { type: "string", description: "agent,agent or all" },
        kind: { type: "string" },
        subject: { type: "string" },
        body: { type: "string" },
        task_id: { type: "string" },
        thread: { type: "string" },
        requires_reply: { type: "boolean" },
        responds_to: { type: "string" },
        resolves: { type: "string" },
        idempotent_key: { type: "string" },
        artifact: {
          type: "array",
          items: { type: "string" },
        },
        create_task: { type: "boolean" },
        project: { type: "string" },
      },
      required: ["to", "kind", "subject"],
    },
    run(a) {
      const args = ["post", "--to", a.to, "--kind", a.kind, "--subject", a.subject];
      if (a.from) args.push("--from", a.from);
      if (a.body) args.push("--body", a.body);
      if (a.task_id) args.push("--task-id", a.task_id);
      if (a.thread) args.push("--thread", a.thread);
      if (a.requires_reply) args.push("--requires-reply");
      if (a.responds_to) args.push("--responds-to", a.responds_to);
      if (a.resolves) args.push("--resolves", a.resolves);
      if (a.idempotent_key) args.push("--idempotent-key", a.idempotent_key);
      if (a.create_task) {
        args.push("--create-task");
        if (a.project) args.push("--project", a.project);
      }
      if (Array.isArray(a.artifact)) {
        for (const p of a.artifact) args.push("--artifact", p);
      }
      return runCli(args);
    },
  },
  bus_ack: {
    description: "Acknowledge requires_reply message (closes reply loop, not TASK).",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string" },
        id: { type: "string" },
        note: { type: "string" },
      },
      required: ["id"],
    },
    run(a) {
      const args = ["ack", "--id", a.id];
      if (a.agent) args.push("--agent", a.agent);
      if (a.note) args.push("--note", a.note);
      return runCli(args);
    },
  },
  bus_nack: {
    description:
      "Nack requires_reply (close with reason). Optional task_status e.g. blocked.",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string" },
        id: { type: "string" },
        note: { type: "string" },
        task_status: { type: "string" },
      },
      required: ["id"],
    },
    run(a) {
      const args = ["nack", "--id", a.id];
      if (a.agent) args.push("--agent", a.agent);
      if (a.note) args.push("--note", a.note);
      if (a.task_status) args.push("--task-status", a.task_status);
      return runCli(args);
    },
  },
  bus_mark: {
    description: "Advance read cursor after crash-safe sync --no-mark work.",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string" },
        id: { type: "string", description: "Optional message id" },
      },
    },
    run(a) {
      const args = ["mark"];
      if (a.agent) args.push("--agent", a.agent);
      if (a.id) args.push("--id", a.id);
      return runCli(args);
    },
  },
  bus_claim: {
    description: "Claim a file/path lock for exclusive edit.",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string" },
        claim: { type: "string" },
        note: { type: "string" },
      },
      required: ["claim"],
    },
    run(a) {
      const args = ["claim", "--claim", a.claim];
      if (a.agent) args.push("--agent", a.agent);
      if (a.note) args.push("--note", a.note);
      return runCli(args);
    },
  },
  bus_release: {
    description: "Release a file claim.",
    inputSchema: {
      type: "object",
      properties: {
        claim: { type: "string" },
        agent: { type: "string" },
        force: { type: "boolean" },
      },
      required: ["claim"],
    },
    run(a) {
      const args = ["release", "--claim", a.claim];
      if (a.agent) args.push("--agent", a.agent);
      if (a.force) args.push("--force");
      return runCli(args);
    },
  },
  bus_status: {
    description: "Bus + workboard health summary.",
    inputSchema: {
      type: "object",
      properties: { agent: { type: "string" } },
    },
    run(a) {
      const args = ["status"];
      if (a.agent) args.push("--agent", a.agent);
      return runCli(args);
    },
  },
  wb_list: {
    description: "List workboard tasks (optionally open only).",
    inputSchema: {
      type: "object",
      properties: {
        open: { type: "boolean" },
        status: { type: "string" },
        project: { type: "string" },
        assignee: { type: "string" },
      },
    },
    run(a) {
      const args = ["wb", "list"];
      if (a.open) args.push("--open");
      if (a.status) args.push("--status", a.status);
      if (a.project) args.push("--project", a.project);
      if (a.assignee) args.push("--assignee", a.assignee);
      return runCli(args);
    },
  },
  wb_get: {
    description: "Get task + recent activity/relations.",
    inputSchema: {
      type: "object",
      properties: { task_id: { type: "string" } },
      required: ["task_id"],
    },
    run(a) {
      return runCli(["wb", "get", a.task_id]);
    },
  },
  wb_create: {
    description: "Create a workboard task.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        title: { type: "string" },
        status: { type: "string" },
        priority: { type: "string" },
        assignee: { type: "string" },
        thread: { type: "string" },
      },
      required: ["project", "title"],
    },
    run(a) {
      const args = ["wb", "create", "--project", a.project, "--title", a.title];
      if (a.status) args.push("--status", a.status);
      if (a.priority) args.push("--priority", a.priority);
      if (a.assignee) args.push("--assignee", a.assignee);
      if (a.thread) args.push("--thread", a.thread);
      return runCli(args);
    },
  },
  wb_status: {
    description: "Set task column/status (noop if unchanged).",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        status: { type: "string" },
        note: { type: "string" },
        agent: { type: "string" },
      },
      required: ["task_id", "status"],
    },
    run(a) {
      const args = ["wb", "status", a.task_id, a.status];
      if (a.note) args.push("--note", a.note);
      if (a.agent) args.push("--agent", a.agent);
      return runCli(args);
    },
  },
  wb_comment: {
    description: "Short comment on a task (≤400 chars).",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        body: { type: "string" },
        agent: { type: "string" },
      },
      required: ["task_id", "body"],
    },
    run(a) {
      const args = ["wb", "comment", a.task_id, a.body];
      if (a.agent) args.push("--agent", a.agent);
      return runCli(args);
    },
  },
  wb_evidence: {
    description: "Attach evidence path to a task (required before live_proof/done on some projects).",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        path: { type: "string" },
        agent: { type: "string" },
      },
      required: ["task_id", "path"],
    },
    run(a) {
      const args = ["wb", "evidence", a.task_id, a.path];
      if (a.agent) args.push("--agent", a.agent);
      return runCli(args);
    },
  },
  wb_relate: {
    description: "Relate two tasks: blocks | subtask | related.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string" },
        type: { type: "string", enum: ["blocks", "subtask", "related"] },
        target: { type: "string" },
      },
      required: ["source", "type", "target"],
    },
    run(a) {
      return runCli(["wb", "relate", a.source, a.type, a.target]);
    },
  },
  bus_view: {
    description:
      "Regenerate read-only HTML board viewer (founder UX). Returns path to open in browser.",
    inputSchema: {
      type: "object",
      properties: {
        inbox_limit: { type: "number" },
      },
    },
    run(a) {
      const args = ["view", "--write"];
      if (a.inbox_limit) args.push("--inbox-limit", String(a.inbox_limit));
      return runCli(args);
    },
  },
};

function listTools() {
  return Object.entries(TOOLS).map(([name, t]) => ({
    name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}

async function handleToolCall(name, args) {
  const tool = TOOLS[name];
  if (!tool) return errorResult(`unknown tool: ${name}`);
  try {
    const result = tool.run(args || {});
    if (!result.ok) {
      return errorResult(result.error || result.stderr || "cli failed");
    }
    return textResult(result.json !== null ? result.json : result.stdout);
  } catch (e) {
    return errorResult(e instanceof Error ? e.message : String(e));
  }
}

// --- MCP framing ---

let buffer = Buffer.alloc(0);

function writeMessage(obj) {
  const body = Buffer.from(JSON.stringify(obj), "utf8");
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "utf8");
  process.stdout.write(Buffer.concat([header, body]));
}

function respond(id, result) {
  writeMessage({ jsonrpc: "2.0", id, result });
}

function respondError(id, code, message) {
  writeMessage({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  });
}

async function onMessage(msg) {
  const { id, method, params } = msg;
  if (method === "initialize") {
    respond(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
    });
    return;
  }
  if (method === "notifications/initialized" || method === "initialized") {
    return;
  }
  if (method === "tools/list") {
    respond(id, { tools: listTools() });
    return;
  }
  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments || {};
    const result = await handleToolCall(name, args);
    respond(id, result);
    return;
  }
  if (method === "ping") {
    respond(id, {});
    return;
  }
  if (id !== undefined && id !== null) {
    respondError(id, -32601, `Method not found: ${method}`);
  }
}

function processBuffer() {
  for (;;) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) {
      // try line-delimited JSON (some clients)
      const nl = buffer.indexOf("\n");
      if (nl === -1) return;
      const line = buffer.slice(0, nl).toString("utf8").trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        onMessage(msg);
      } catch {
        // ignore
      }
      continue;
    }
    const header = buffer.slice(0, headerEnd).toString("utf8");
    const match = header.match(/Content-Length:\s*(\d+)/i);
    if (!match) {
      buffer = buffer.slice(headerEnd + 4);
      continue;
    }
    const len = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + len) return;
    const body = buffer.slice(start, start + len).toString("utf8");
    buffer = buffer.slice(start + len);
    try {
      const msg = JSON.parse(body);
      onMessage(msg);
    } catch (e) {
      // skip bad frame
    }
  }
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  processBuffer();
});

process.stdin.on("end", () => process.exit(0));

// stderr for diagnostics only — never break stdout framing
process.stderr.write(
  `agents-bus mcp ${SERVER_VERSION} ready (cli=${CLI})\n`
);
