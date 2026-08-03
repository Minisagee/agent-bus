/**
 * Build embedded read-only board HTML for agents-bus v2.1.1.
 * Open workboard/viewer.html in a browser (file:// works — data is embedded).
 */
export function buildViewerHtml(data) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>agents-bus board · ${escapeHtml(data.project_name || "workboard")}</title>
<style>
  :root {
    --bg: #0f1419;
    --panel: #1a222d;
    --text: #e7ecf3;
    --muted: #8b9bb4;
    --line: #2a3544;
    --accent: #5b9fd4;
    --backlog: #6b7280;
    --todo: #3b82f6;
    --progress: #f59e0b;
    --blocked: #ef4444;
    --review: #a78bfa;
    --live: #10b981;
    --done: #4b5563;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; font-family: "Segoe UI", system-ui, sans-serif;
    background: var(--bg); color: var(--text);
    min-height: 100vh;
  }
  header {
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--line);
    display: flex; flex-wrap: wrap; gap: .75rem; align-items: baseline;
    justify-content: space-between;
  }
  header h1 { font-size: 1.1rem; font-weight: 600; margin: 0; letter-spacing: .02em; }
  header .meta { color: var(--muted); font-size: .85rem; }
  .banner {
    background: #243044; color: var(--muted); padding: .5rem 1.25rem; font-size: .8rem;
    border-bottom: 1px solid var(--line);
  }
  .board {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: .75rem;
    padding: 1rem;
    align-items: start;
  }
  .col {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    min-height: 120px;
  }
  .col h2 {
    margin: 0; padding: .55rem .7rem;
    font-size: .75rem; text-transform: uppercase; letter-spacing: .06em;
    border-bottom: 1px solid var(--line);
    display: flex; justify-content: space-between;
  }
  .col h2 .dot { width: .5rem; height: .5rem; border-radius: 50%; display: inline-block; margin-right: .35rem; }
  .col[data-status="backlog"] h2 .dot { background: var(--backlog); }
  .col[data-status="todo"] h2 .dot { background: var(--todo); }
  .col[data-status="in_progress"] h2 .dot { background: var(--progress); }
  .col[data-status="blocked"] h2 .dot { background: var(--blocked); }
  .col[data-status="review"] h2 .dot { background: var(--review); }
  .col[data-status="live_proof"] h2 .dot { background: var(--live); }
  .col[data-status="done"] h2 .dot,
  .col[data-status="cancelled"] h2 .dot { background: var(--done); }
  .card {
    margin: .45rem; padding: .55rem .6rem;
    background: #121820; border: 1px solid var(--line);
    border-radius: 6px; cursor: pointer;
    transition: border-color .12s;
  }
  .card:hover { border-color: var(--accent); }
  .card .id { font-size: .7rem; color: var(--accent); font-family: ui-monospace, monospace; }
  .card .title { font-size: .85rem; margin: .25rem 0 .35rem; line-height: 1.3; }
  .card .tags { font-size: .7rem; color: var(--muted); display: flex; flex-wrap: wrap; gap: .35rem; }
  .layout { display: grid; grid-template-columns: 1fr 320px; gap: 0; min-height: calc(100vh - 90px); }
  @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
  aside {
    border-left: 1px solid var(--line);
    background: var(--panel);
    padding: 1rem;
    overflow: auto;
    max-height: calc(100vh - 90px);
  }
  aside h3 { margin: 0 0 .75rem; font-size: .95rem; }
  aside .empty { color: var(--muted); font-size: .85rem; }
  aside pre {
    white-space: pre-wrap; word-break: break-word;
    font-size: .75rem; background: #0c1016; padding: .6rem;
    border-radius: 6px; border: 1px solid var(--line);
  }
  .act { border-bottom: 1px solid var(--line); padding: .45rem 0; font-size: .8rem; }
  .act .t { color: var(--muted); font-size: .7rem; }
  .msg { font-size: .78rem; margin: .4rem 0; padding: .4rem; background: #0c1016; border-radius: 4px; }
</style>
</head>
<body>
<header>
  <h1>agents-bus · workboard</h1>
  <div class="meta" id="meta"></div>
</header>
<div class="banner">Read-only viewer · regenerate with <code>agent-bus view --write</code> · not a SoR (JSONL is)</div>
<div class="layout">
  <main class="board" id="board"></main>
  <aside id="detail"><p class="empty">Select a task</p></aside>
</div>
<script>
const DATA = ${json};
const STATUSES = DATA.statuses || ["backlog","todo","in_progress","blocked","review","live_proof","done","cancelled"];
const meta = document.getElementById("meta");
meta.textContent = (DATA.generated_at || "") + " · open " + (DATA.open_count ?? "?") + "/" + (DATA.total ?? "?") + " · " + (DATA.cli_version || "");
const board = document.getElementById("board");
const detail = document.getElementById("detail");
const byStatus = {};
for (const s of STATUSES) byStatus[s] = [];
for (const t of (DATA.tasks || [])) {
  const s = t.status || "backlog";
  if (!byStatus[s]) byStatus[s] = [];
  byStatus[s].push(t);
}
for (const s of STATUSES) {
  const col = document.createElement("section");
  col.className = "col";
  col.dataset.status = s;
  const h = document.createElement("h2");
  h.innerHTML = '<span><span class="dot"></span>' + s + '</span><span>' + byStatus[s].length + '</span>';
  col.appendChild(h);
  for (const t of byStatus[s]) {
    const c = document.createElement("div");
    c.className = "card";
    c.innerHTML = '<div class="id">' + esc(t.id) + '</div><div class="title">' + esc(t.title || "") + '</div><div class="tags">'
      + (t.assignee ? '<span>@' + esc(t.assignee) + '</span>' : '')
      + (t.priority ? '<span>' + esc(t.priority) + '</span>' : '')
      + (t.project ? '<span>' + esc(t.project) + '</span>' : '')
      + '</div>';
    c.onclick = () => show(t.id);
    col.appendChild(c);
  }
  board.appendChild(col);
}
function esc(s) {
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}
function show(id) {
  const t = (DATA.tasks || []).find(x => x.id === id);
  if (!t) return;
  const acts = (DATA.activity || []).filter(a => a.task_id === id).slice(-30).reverse();
  const msgs = (DATA.messages || []).filter(m => m.task_id === id).slice(-20).reverse();
  const rels = (DATA.relations || []).filter(r => r.source === id || r.target === id);
  detail.innerHTML = '<h3>' + esc(t.id) + '</h3><p>' + esc(t.title || "") + '</p>'
    + '<pre>' + esc(JSON.stringify({
      status: t.status, priority: t.priority, assignee: t.assignee,
      evidence: t.evidence, artifacts: t.artifacts, thread_id: t.thread_id
    }, null, 2)) + '</pre>'
    + '<h3>Relations</h3>' + (rels.length ? rels.map(r => '<div class="act">' + esc(r.type) + ': ' + esc(r.source) + ' → ' + esc(r.target) + '</div>').join('') : '<p class="empty">none</p>')
    + '<h3>Activity</h3>' + (acts.length ? acts.map(a => '<div class="act"><div class="t">' + esc(a.ts||'') + ' · ' + esc(a.actor||'') + ' · ' + esc(a.kind||'') + '</div>' + esc(a.body||'') + '</div>').join('') : '<p class="empty">none</p>')
    + '<h3>Bus messages</h3>' + (msgs.length ? msgs.map(m => '<div class="msg"><strong>' + esc(m.kind) + '</strong> ' + esc(m.subject||'') + '<br/><span class="t">' + esc(m.from) + ' → ' + esc((m.to||[]).join(',')) + '</span></div>').join('') : '<p class="empty">none linked</p>');
}
</script>
</body>
</html>`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
