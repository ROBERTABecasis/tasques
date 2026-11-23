// 🏠 Tasques de la llar — planificador setmanal + registre + marcador
// Dades: Notion (via /api). Tot el càlcul de punts es fa aquí al navegador.

const PEOPLE = ["Robert", "Emma"];
const WHO_ALL = ["Robert", "Emma", "Els dos"];
const DAYS = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];
const DAY_NAMES = ["Dilluns", "Dimarts", "Dimecres", "Dijous", "Divendres", "Dissabte", "Diumenge"];
const MONTHS = ["gen", "feb", "març", "abr", "maig", "juny", "jul", "ag", "set", "oct", "nov", "des"];
const MONTHS_LONG = ["Gener", "Febrer", "Març", "Abril", "Maig", "Juny", "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre"];
const CATEGORIES = ["Cuina", "Neteja", "Roba", "Compres", "Organització", "Altre"];
const COLOR = { Robert: "#337ea9", Emma: "#c14c8a", "Els dos": "#448361" };
const other = (p) => (p === "Robert" ? "Emma" : "Robert");

const S = {
  data: null,
  me: localStorage.getItem("me") || null,
  tab: localStorage.getItem("tab") || "week",
  pin: localStorage.getItem("pin") || "",
  week: mondayOf(new Date()),
  month: null,
  logWho: null,
  logDate: null,
  pending: 0,
  needPin: false,
  cur: null,
};

// ───────────── utilitats ─────────────
function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function parse(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function today() { return iso(new Date()); }
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
function short(s) { const d = parse(s); return `${DAYS[(d.getDay() + 6) % 7].toLowerCase()} ${d.getDate()}`; }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").trim().toLowerCase();
const tagFor = (who) => `<span class="tag ${who === "Els dos" ? "both" : esc(who)}">${esc(who)}</span>`;
const fmtPts = (n) => (Number.isInteger(n) ? n : n.toFixed(1)) + " p";
const taskById = (id) => S.data.tasks.find((t) => t.id === id);
const taskPts = (t) => (t && typeof t.points === "number" ? t.points : 1);
const logPts = (e) => (typeof e.points === "number" ? e.points : taskPts(taskById(e.taskId) || S.data.tasks.find((t) => norm(t.name) === norm(e.name))));
const rotationWho = (weekStart) => (isoWeek(weekStart) % 2 === 0 ? "Robert" : "Emma");

// ───────────── API ─────────────
async function api(method, path, body) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json", "x-pin": S.pin },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) {
    S.pin = ""; localStorage.removeItem("pin"); S.needPin = true; render();
    throw new Error("Cal el PIN");
  }
  if (!r.ok) throw new Error(j.error || "Error " + r.status);
  return j;
}

async function load() {
  try {
    const d = await api("GET", "data");
    if (S.pending === 0) { S.data = d; S.needPin = false; render(); }
  } catch (e) {
    if (!S.data && !S.needPin) document.getElementById("app").innerHTML = `<div class="empty">No s'han pogut carregar les dades.<br><small>${esc(e.message)}</small></div>`;
  }
}

// Canvi optimista: s'aplica en local, es desa a Notion i es torna a carregar
async function mutate(local, remote, msg, undo) {
  local(S.data); render();
  S.pending++; saving(true);
  try {
    const r = await remote();
    if (msg) toast(msg, undo ? () => undo(r) : null);
  } catch (e) {
    toast("⚠️ " + e.message);
  } finally {
    S.pending--;
    if (S.pending === 0) { saving(false); await load(); }
  }
}
const tmpId = () => "tmp-" + Math.random().toString(36).slice(2);

function logTask({ taskId, name, who, date, points, note }, silent) {
  const id = tmpId();
  return mutate(
    (d) => d.log.unshift({ id, taskId, name, who, date, points, note }),
    () => api("POST", "log", { taskId, name, who, date, points, note }),
    silent ? null : `✓ ${name} · ${who}`,
    (r) => deleteLog(r.id, true)
  );
}
function deleteLog(id, silent) {
  const e = S.data.log.find((x) => x.id === id);
  return mutate(
    (d) => { d.log = d.log.filter((x) => x.id !== id); },
    () => api("DELETE", "log?id=" + encodeURIComponent(id)),
    silent ? "Desfet" : "Registre esborrat",
    !silent && e ? () => logTask(e, true) : null
  );
}
function addPlan({ taskId, name, who, date, anyDay }) {
  const id = tmpId();
  return mutate(
    (d) => d.plan.push({ id, taskId, name, who, date, anyDay }),
    () => api("POST", "plan", { taskId, name, who, date, anyDay }),
    `🗓️ ${name} → ${who}`,
    (r) => removePlan(r.id, true)
  );
}
function removePlan(id, silent) {
  return mutate(
    (d) => { d.plan = d.plan.filter((x) => x.id !== id); },
    () => api("DELETE", "plan?id=" + encodeURIComponent(id)),
    silent ? "Desfet" : "Tret de la setmana"
  );
}
function patchTask(id, changes) {
  return mutate(
    (d) => Object.assign(d.tasks.find((t) => t.id === id), changes),
    () => api("PATCH", "task", { id, ...changes })
  );
}

// ───────────── càlcul de la setmana ─────────────
function computeWeek(start) {
  const days = [...Array(7)].map((_, i) => iso(addDays(start, i)));
  const first = days[0], last = days[6], now = today();
  const inWeek = (d) => d >= first && d <= last;
  const items = [];

  // Tasques fixes (configurades al catàleg)
  for (const t of S.data.tasks) {
    if (!t.fixedWho) continue;
    const who = t.fixedWho === "Rotació" ? rotationWho(start) : t.fixedWho;
    const base = { fixed: true, rotation: t.fixedWho === "Rotació", taskId: t.id, name: t.name, who };
    if (t.fixedDays?.length) {
      for (const dn of t.fixedDays) {
        const i = DAYS.indexOf(dn);
        if (i >= 0) items.push({ ...base, key: `fix:${t.id}:${i}`, date: days[i] });
      }
    } else items.push({ ...base, key: `fix:${t.id}`, date: null });
  }
  // Planificació puntual
  for (const p of S.data.plan) {
    if (!inWeek(p.date)) continue;
    items.push({ key: p.id, planId: p.id, taskId: p.taskId, name: p.name, who: p.who, date: p.anyDay ? null : p.date });
  }
  for (const it of items) it.points = taskPts(taskById(it.taskId));

  const logs = S.data.log.filter((e) => inWeek(e.date)).map((e) => ({ ...e, pts: logPts(e), used: false }));
  const same = (it, e) => (it.taskId && e.taskId === it.taskId) || norm(e.name) === norm(it.name);
  const whoFits = (it, e) => e.who === it.who || e.who === "Els dos" || it.who === "Els dos";

  // 1a passada: mateix dia
  const dated = items.filter((i) => i.date).sort((a, b) => a.date.localeCompare(b.date));
  for (const it of dated) {
    const c = logs.filter((e) => !e.used && same(it, e) && e.date === it.date).sort((a, b) => whoFits(it, b) - whoFits(it, a));
    if (c[0]) { it.log = c[0]; c[0].used = true; }
  }
  // 2a passada: qualsevol dia de la setmana (el més proper)
  const rest = [...dated, ...items.filter((i) => !i.date)].filter((i) => !i.log);
  for (const it of rest) {
    const ref = it.date || now;
    const dist = (e) => Math.abs(parse(e.date) - parse(ref));
    const c = logs.filter((e) => !e.used && same(it, e)).sort((a, b) => whoFits(it, b) - whoFits(it, a) || dist(a) - dist(b));
    if (c[0]) { it.log = c[0]; c[0].used = true; }
  }
  for (const it of items) {
    if (it.log) it.status = whoFits(it, it.log) ? "done" : "covered";
    else it.status = (it.date ? it.date < now : last < now) ? "missed" : "pending";
  }
  const extras = logs.filter((e) => !e.used);

  // Punts per persona
  const stats = {};
  for (const P of PEOPLE) {
    const mine = (w) => w === P || w === "Els dos";
    const planned = items.filter((i) => mine(i.who));
    const covered = items.filter((i) => i.who === P && i.status === "covered");
    const coveringOthers = items.filter((i) => i.status === "covered" && i.log.who === P);
    const myExtras = extras.filter((e) => e.who === P);
    const coveredPts = sum(covered.map((i) => i.points));
    const extraPts = sum(coveringOthers.map((i) => i.log.pts)) + sum(myExtras.map((e) => e.pts));
    stats[P] = {
      earned: sum(logs.filter((e) => mine(e.who)).map((e) => e.pts)),
      planned: sum(planned.map((i) => i.points)),
      doneCount: planned.filter((i) => i.status === "done").length,
      plannedCount: planned.length,
      pending: planned.filter((i) => i.status === "pending"),
      missed: planned.filter((i) => i.status === "missed"),
      covered,
      coveredBy: coveringOthers,
      myExtras,
      coveredPts,
      extraPts,
    };
  }
  // Saldo net: el que cadascú ha fet de més (cobrir l'altre + extres no planificats).
  // Qui en té menys "deu" la diferència a l'altre.
  for (const P of PEOPLE) stats[P].balance = stats[P].extraPts - stats[other(P)].extraPts;
  return { start, days, first, last, items, extras, logs, stats };
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

// Suggeriments per compensar punts
function suggestions(P, owed, W) {
  const doneIds = new Set(W.logs.map((e) => e.taskId).filter(Boolean));
  const assigned = new Set(W.items.filter((i) => i.status === "pending" || i.status === "missed").map((i) => i.taskId));
  return S.data.tasks
    .filter((t) => !doneIds.has(t.id) && !assigned.has(t.id))
    .sort((a, b) => Math.abs(taskPts(a) - owed) - Math.abs(taskPts(b) - owed) || (a.lastDone || "").localeCompare(b.lastDone || ""))
    .slice(0, 5);
}

// ───────────── render ─────────────
function render() {
  const app = document.getElementById("app");
  if (S.needPin) { app.innerHTML = pinView(); document.getElementById("pin")?.focus(); return; }
  if (!S.data) return;
  const tabs = [["week", "🗓️ Setmana"], ["log", "✅ Registrar"], ["stats", "📊 Marcador"], ["tasks", "⚙️ Tasques"]];
  const body = { week: weekView, log: logView, stats: statsView, tasks: tasksView }[S.tab] || weekView;
  app.innerHTML = `
  <div class="page">
    <div class="page-icon">🏠</div>
    <h1 class="page-title">Tasques de la llar</h1>
    <div class="props">
      <div class="prop">👤 Sóc
        <div class="seg">${PEOPLE.map((p) => `<button class="${S.me === p ? "on" : ""}" data-act="me" data-who="${p}">${p}</button>`).join("")}</div>
      </div>
      <div class="prop">🔄 Rotació aquesta setmana: ${tagFor(rotationWho(S.week))}</div>
    </div>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${S.tab === k ? "on" : ""}" data-act="tab" data-tab="${k}">${l}</button>`).join("")}</div>
    ${body()}
  </div>`;
}

function pinView() {
  return `<div class="pin-box">
    <div class="page-icon">🔒</div>
    <div class="sub" style="color:var(--muted)">Introdueix el PIN de casa</div>
    <input id="pin" class="field" type="password" inputmode="numeric" autocomplete="off">
    <button class="btn primary" data-act="pin">Entrar</button>
  </div>`;
}

// ── Setmana ──
function weekView() {
  const W = (S.cur = computeWeek(S.week));
  const s = parse(W.first), e = parse(W.last);
  const label = s.getMonth() === e.getMonth()
    ? `${s.getDate()} – ${e.getDate()} ${MONTHS[e.getMonth()]} ${e.getFullYear()}`
    : `${s.getDate()} ${MONTHS[s.getMonth()]} – ${e.getDate()} ${MONTHS[e.getMonth()]} ${e.getFullYear()}`;
  const isThis = iso(S.week) === iso(mondayOf(new Date()));

  return `
  <div class="weeknav">
    <button class="icon-btn" data-act="wk" data-d="-7" title="Setmana anterior">‹</button>
    <h2>Setmana ${isoWeek(S.week)} · ${label}</h2>
    <button class="icon-btn" data-act="wk" data-d="7" title="Setmana següent">›</button>
    ${isThis ? "" : `<button class="btn" data-act="wk" data-d="0">Avui</button>`}
  </div>
  <div class="scores">${PEOPLE.map((P) => scoreCard(P, W)).join("")}</div>
  ${callouts(W)}
  <div class="board">
    ${W.days.map((d, i) => dayCol(W, d, i)).join("")}
    ${dayCol(W, null, 7)}
  </div>`;
}

function scoreCard(P, W) {
  const st = W.stats[P];
  const pct = st.planned ? Math.min(100, (st.earned / st.planned) * 100) : st.earned ? 100 : 0;
  let line = `<b>${st.doneCount}/${st.plannedCount}</b> planificades fetes`;
  if (st.balance < 0) line += ` · <span style="color:#d9730d">deu ${fmtPts(-st.balance)}</span>`;
  else if (st.balance > 0) line += ` · <span style="color:#448361">+${fmtPts(st.balance)} a favor</span>`;
  return `<div class="score ${S.me === P ? "me" : ""}">
    <div class="who"><span class="dot" style="background:${COLOR[P]}"></span>${P.toUpperCase()}</div>
    <div class="big">${fmtPts(st.earned).replace(" p", "")}<small> / ${fmtPts(st.planned)}</small></div>
    <div class="bar"><i style="width:${pct}%;background:${COLOR[P]}"></i></div>
    <div class="line">${line}</div>
  </div>`;
}

function callouts(W) {
  let out = "";
  if (S.data.warnings?.some((w) => w.startsWith("plan:")))
    out += `<div class="callout warn"><div class="ci">⚠️</div><div class="cb">La integració de Notion no té accés a <b>🗓️ Planificació setmanal</b>: les fixes i el registre funcionen, però no es pot planificar a mà. A Notion: obre la base → <b>···</b> → Connexions → afegeix la integració.</div></div>`;
  const order = S.me ? [S.me, other(S.me)] : PEOPLE;
  for (const P of order) {
    const st = W.stats[P];
    if (st.balance >= 0) continue;
    const owed = -st.balance;
    const you = P === S.me;
    const by = other(P);
    const byName = you ? (by === "Emma" ? "L'Emma" : "En Robert") : by;
    const cov = W.stats[by].coveredBy.map((i) => `<b>${esc(i.name)}</b>`);
    const ext = W.stats[by].myExtras.map((e) => `<b>${esc(e.name)}</b>`);
    const what = [
      cov.length ? `${you ? "t'ha cobert" : `ha cobert a ${P}`} ${cov.join(", ")}` : "",
      ext.length ? `ha fet de més ${ext.join(", ")}` : "",
    ].filter(Boolean).join(" i ");
    const sug = suggestions(P, owed, W);
    out += `<div class="callout warn"><div class="ci">💡</div><div class="cb">
      ${byName} ${what}.
      ${you ? "Et toca" : `A ${P} li toca`} compensar <b>${fmtPts(owed)}</b> — tria una tasca:
      <div class="suggest">${sug.map((t) => `<button class="chip" data-act="comp" data-id="${t.id}" data-who="${P}">${esc(t.name)} <span class="pts">${fmtPts(taskPts(t))}</span></button>`).join("")}</div>
    </div></div>`;
  }
  const now = today();
  if (S.me && now >= W.first && now <= W.last) {
    const mineToday = W.items.filter((i) => (i.who === S.me || i.who === "Els dos") && i.date === now && i.status === "pending");
    if (mineToday.length) out += `<div class="callout"><div class="ci">📌</div><div class="cb">Avui et toca: ${mineToday.map((i) => `<b>${esc(i.name)}</b>`).join(", ")}</div></div>`;
  }
  return out;
}

function dayCol(W, d, i) {
  const any = d === null;
  const items = W.items.filter((it) => (any ? !it.date : it.date === d));
  const order = { pending: 0, missed: 1, covered: 2, done: 3 };
  items.sort((a, b) => order[a.status] - order[b.status] || a.who.localeCompare(b.who) || a.name.localeCompare(b.name));
  const extras = any ? [] : W.extras.filter((e) => e.date === d);
  const head = any
    ? `<div class="col-h">Qualsevol dia <span>setmana</span></div>`
    : `<div class="col-h">${DAY_NAMES[i]} <span>${parse(d).getDate()}</span></div>`;
  return `<div class="col ${any ? "any" : ""} ${d === today() ? "today" : ""}">
    ${head}
    ${items.map(card).join("")}
    ${extras.map(extraCard).join("")}
    <button class="add" data-act="add" data-day="${d || ""}">＋ Afegir</button>
  </div>`;
}

function card(it) {
  const ck = it.status === "done" ? "✓" : it.status === "covered" ? "↪" : "";
  let meta = tagFor(it.who);
  if (it.status === "covered") meta += `<span class="tag yel">fet per ${esc(it.log.who)}</span>`;
  if (it.status === "done" && it.log.who !== it.who) meta += `<span class="tag gray">${esc(it.log.who)}</span>`;
  if (it.status === "missed") meta += `<span class="tag red">no fet</span>`;
  if (it.fixed) meta += `<span class="pts" title="${it.rotation ? "Rotació" : "Fixa"}">${it.rotation ? "🔄" : "📌"}</span>`;
  return `<div class="card ${it.status}" data-act="item" data-key="${esc(it.key)}">
    <div class="t"><span class="ck">${ck}</span><span class="n">${esc(it.name)}</span></div>
    <div class="m">${meta}<span class="pts" style="margin-left:auto">${fmtPts(it.points)}</span></div>
  </div>`;
}
function extraCard(e) {
  return `<div class="card extra done" data-act="extra" data-id="${esc(e.id)}">
    <div class="t"><span class="ck">✓</span><span class="n">${esc(e.name)}</span></div>
    <div class="m">${tagFor(e.who)}<span class="tag gray">extra</span><span class="pts" style="margin-left:auto">+${fmtPts(e.pts)}</span></div>
  </div>`;
}

// ── Registrar ──
function logView() {
  const who = S.logWho || S.me || "Robert";
  const date = S.logDate || today();
  const byCat = {};
  for (const t of S.data.tasks) (byCat[t.category || "Altre"] ||= []).push(t);
  const cats = CATEGORIES.filter((c) => byCat[c]);
  const recent = S.data.log.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 25);

  return `
  <div class="form-row">
    <span>Qui</span>
    <div class="seg">${WHO_ALL.map((p) => `<button class="${who === p ? "on" : ""}" data-act="logwho" data-who="${p}">${p}</button>`).join("")}</div>
    <span>Quan</span>
    <input type="date" class="field" id="logdate" value="${date}" max="${today()}">
    <input class="field" id="lognote" placeholder="Nota (opcional)" style="flex:1;min-width:140px">
  </div>
  <div class="section">
    <h3>Què s'ha fet? Toca per registrar-ho</h3>
    ${cats.map((c) => `
      <div style="font-size:12px;color:var(--faint);margin:10px 0 6px">${c}</div>
      <div class="grid-tasks">${byCat[c].sort((a, b) => a.name.localeCompare(b.name)).map((t) => `
        <button class="tbtn" data-act="quicklog" data-id="${t.id}">
          <span>${esc(t.name)}<br><span class="sub">${t.lastDone ? `últim: ${short(t.lastDone)} · ${esc(t.lastWho || "")}` : "mai"}</span></span>
          <span class="pts">${fmtPts(taskPts(t))}</span>
        </button>`).join("")}</div>`).join("")}
  </div>
  <div class="section">
    <h3>Una altra cosa</h3>
    <div class="form-row" style="color:inherit">
      <input class="field" id="custname" placeholder="Què has fet?" style="flex:1;min-width:180px">
      <input class="field" id="custpts" type="number" min="0" max="20" value="1" style="width:64px"> <span style="color:var(--muted)">punts</span>
      <button class="btn primary" data-act="customlog">Registrar</button>
    </div>
  </div>
  <div class="section">
    <h3>Últims registres</h3>
    <div class="list">${recent.map((e) => `
      <div class="row">
        <span class="d">${short(e.date)}</span>
        <span class="grow">${esc(e.name)} ${e.note ? `<span class="note">— ${esc(e.note)}</span>` : ""}</span>
        ${tagFor(e.who)}
        <span class="pts">${fmtPts(logPts(e))}</span>
        <button class="icon-btn" data-act="dellog" data-id="${esc(e.id)}" title="Esborrar">×</button>
      </div>`).join("") || `<div class="empty">Encara res</div>`}
    </div>
  </div>`;
}

// ── Marcador ──
function statsView() {
  const months = [...new Set([today().slice(0, 7), ...S.data.log.map((e) => e.date.slice(0, 7))])].sort().reverse();
  if (S.month === null) S.month = months[0];
  const entries = S.data.log.filter((e) => S.month === "all" || e.date.startsWith(S.month));
  const pts = { Robert: 0, Emma: 0 }, cnt = { Robert: 0, Emma: 0 }, byTask = {};
  for (const e of entries) {
    const p = logPts(e);
    for (const P of PEOPLE) if (e.who === P || e.who === "Els dos") { pts[P] += p; cnt[P]++; }
    const b = (byTask[e.name] ||= { Robert: 0, Emma: 0, total: 0 });
    if (e.who === "Els dos") { b.Robert += p / 2; b.Emma += p / 2; } else if (b[e.who] !== undefined) b[e.who] += p;
    b.total += p;
  }
  const tot = pts.Robert + pts.Emma || 1;
  const rows = Object.entries(byTask).sort((a, b) => b[1].total - a[1].total);
  const max = Math.max(1, ...rows.map((r) => r[1].total));

  // Últimes 8 setmanes
  const weeks = [...Array(8)].map((_, i) => mondayOf(addDays(new Date(), -7 * (7 - i))));
  const wk = weeks.map((m) => {
    const a = iso(m), b = iso(addDays(m, 6));
    const r = { label: `${m.getDate()} ${MONTHS[m.getMonth()]}`, Robert: 0, Emma: 0 };
    for (const e of S.data.log) if (e.date >= a && e.date <= b) for (const P of PEOPLE) if (e.who === P || e.who === "Els dos") r[P] += logPts(e);
    return r;
  });
  const wmax = Math.max(1, ...wk.map((r) => Math.max(r.Robert, r.Emma)));

  return `
  <div class="months seg" style="display:flex;width:max-content;max-width:100%">
    ${months.map((m) => `<button class="${S.month === m ? "on" : ""}" data-act="month" data-m="${m}">${MONTHS_LONG[+m.slice(5) - 1]} ${m.slice(2, 4)}</button>`).join("")}
    <button class="${S.month === "all" ? "on" : ""}" data-act="month" data-m="all">Tot</button>
  </div>
  <div class="scores">${PEOPLE.map((P) => `
    <div class="score">
      <div class="who"><span class="dot" style="background:${COLOR[P]}"></span>${P.toUpperCase()}</div>
      <div class="big">${fmtPts(pts[P]).replace(" p", "")}<small> punts</small></div>
      <div class="bar"><i style="width:${(pts[P] / tot) * 100}%;background:${COLOR[P]}"></i></div>
      <div class="line"><b>${cnt[P]}</b> tasques · ${Math.round((pts[P] / tot) * 100)}%</div>
    </div>`).join("")}
  </div>
  <div class="section">
    <h3>Últimes setmanes</h3>
    ${wk.map((r) => `<div class="bar-row"><span class="l">${r.label}</span>
      <div style="display:flex;flex-direction:column;gap:2px">
        <div class="hbar" style="height:7px;background:none"><i style="width:${(r.Robert / wmax) * 100}%;background:${COLOR.Robert}"></i></div>
        <div class="hbar" style="height:7px;background:none"><i style="width:${(r.Emma / wmax) * 100}%;background:${COLOR.Emma}"></i></div>
      </div>
      <span class="c">${r.Robert} / ${r.Emma}</span></div>`).join("")}
  </div>
  <div class="section">
    <h3>Per tasca (punts Robert / Emma)</h3>
    ${rows.map(([n, b]) => `<div class="bar-row"><span class="l" title="${esc(n)}">${esc(n)}</span>
      <div class="hbar" style="width:${(b.total / max) * 100}%"><i style="width:${(b.Robert / b.total) * 100}%;background:${COLOR.Robert}"></i><i style="width:${(b.Emma / b.total) * 100}%;background:${COLOR.Emma}"></i></div>
      <span class="c">${+b.Robert.toFixed(1)} / ${+b.Emma.toFixed(1)}</span></div>`).join("") || `<div class="empty">Cap tasca en aquest període</div>`}
  </div>`;
}

// ── Catàleg de tasques ──
function tasksView() {
  const list = S.data.tasks.slice().sort((a, b) => (a.category || "").localeCompare(b.category || "") || a.name.localeCompare(b.name));
  return `
  <div class="callout"><div class="ci">📌</div><div class="cb">
    Les <b>tasques fixes</b> apareixen soles cada setmana. Tria de qui són i quins dies (sense dies = un cop qualsevol dia de la setmana).
    <b>Rotació</b> alterna cada setmana: setmanes parells Robert, senars Emma.
  </div></div>
  <div class="table-wrap"><table class="table">
    <thead><tr><th>Tasca</th><th>Categoria</th><th>Punts</th><th>Fixa de</th><th>Dies</th><th>Última</th></tr></thead>
    <tbody>${list.map((t) => `<tr>
      <td>${esc(t.name)}</td>
      <td><span class="tag gray">${esc(t.category || "—")}</span></td>
      <td><input class="field" type="number" min="0" max="20" step="0.5" value="${t.points ?? ""}" data-chg="points" data-id="${t.id}"></td>
      <td><select class="field" data-chg="fixedWho" data-id="${t.id}">
        ${["", "Robert", "Emma", "Rotació"].map((o) => `<option value="${o}" ${(t.fixedWho || "") === o ? "selected" : ""}>${o || "—"}</option>`).join("")}
      </select></td>
      <td><div class="daypick">${DAYS.map((d) => `<button class="${t.fixedDays?.includes(d) ? "on" : ""}" data-act="day" data-id="${t.id}" data-d="${d}" ${t.fixedWho ? "" : "disabled style='opacity:.35'"}>${d}</button>`).join("")}</div></td>
      <td style="color:var(--faint);font-size:12px;white-space:nowrap">${t.lastDone ? `${short(t.lastDone)} · ${esc(t.lastWho || "")}` : "—"}</td>
    </tr>`).join("")}</tbody>
  </table></div>
  <div class="section" style="margin-top:20px">
    <h3>Nova tasca</h3>
    <div class="form-row" style="color:inherit">
      <input class="field" id="newname" placeholder="Nom de la tasca" style="flex:1;min-width:180px">
      <select class="field" id="newcat">${CATEGORIES.map((c) => `<option>${c}</option>`).join("")}</select>
      <input class="field" id="newpts" type="number" min="0" max="20" value="2" style="width:64px"> <span style="color:var(--muted)">punts</span>
      <button class="btn primary" data-act="newtask">Afegir</button>
    </div>
  </div>`;
}

// ───────────── fulls (popups) ─────────────
function sheet(html) {
  document.getElementById("sheet-root").innerHTML = `<div class="overlay" data-act="close"><div class="sheet">${html}</div></div>`;
}
function closeSheet() { document.getElementById("sheet-root").innerHTML = ""; }

// Data per registrar una tasca d'aquesta setmana: avui si cau dins, si no el dia planificat o el diumenge
function logDateFor(it, W) {
  const now = today();
  if (it.date) return it.date <= now ? it.date : now >= W.first ? now : it.date;
  return now >= W.first && now <= W.last ? now : now > W.last ? W.last : W.first;
}

function itemSheet(it) {
  const W = S.cur;
  const when = it.date ? `${DAY_NAMES[(parse(it.date).getDay() + 6) % 7]} ${parse(it.date).getDate()}` : "Qualsevol dia";
  let h = `<h4>${esc(it.name)}</h4><div class="sub">${when} · toca a ${esc(it.who)} · ${fmtPts(it.points)} ${it.fixed ? (it.rotation ? "· 🔄 rotació" : "· 📌 fixa") : ""}</div><div class="menu">`;
  if (it.log) {
    h += `<div class="sub" style="margin:0 8px 6px">✓ Fet per <b>${esc(it.log.who)}</b> el ${short(it.log.date)}</div>
      <button data-act="dellog" data-id="${esc(it.log.id)}">↩️ Desfer (esborrar el registre)</button>`;
  } else {
    const d = logDateFor(it, W);
    const order = S.me ? [S.me, other(S.me), "Els dos"] : WHO_ALL;
    h += order.map((p) => `<button data-act="done" data-key="${esc(it.key)}" data-who="${p}" data-date="${d}">✅ Fet per ${p === S.me ? `mi (${p})` : p === "Els dos" ? "tots dos" : p}</button>`).join("");
  }
  if (it.planId) {
    h += `<div class="sep"></div>`;
    if (it.who !== "Els dos") h += `<button data-act="reassign" data-key="${esc(it.key)}" data-who="${other(it.who)}">🔁 Passar-la a ${other(it.who)}</button>`;
    h += `<button class="danger" data-act="unplan" data-id="${esc(it.planId)}">🗑️ Treure de la setmana</button>`;
  } else if (it.fixed) {
    h += `<div class="sep"></div><div class="sub" style="margin:4px 8px">És una tasca fixa: es canvia a ⚙️ Tasques.</div>`;
  }
  sheet(h + `</div>`);
}

function addSheet(day) {
  const W = S.cur;
  const mode = S.addMode || "plan";
  const who = S.addWho || S.me || "Robert";
  const dayLabel = day ? `${DAY_NAMES[(parse(day).getDay() + 6) % 7]} ${parse(day).getDate()}` : "Qualsevol dia de la setmana";
  const tasks = S.data.tasks.slice().sort((a, b) => a.name.localeCompare(b.name));
  sheet(`
    <h4>Afegir · ${dayLabel}</h4>
    <div class="form-row" style="margin:10px 0">
      <div class="seg">
        <button class="${mode === "plan" ? "on" : ""}" data-act="addmode" data-m="plan" data-day="${day || ""}">🗓️ Planificar</button>
        <button class="${mode === "done" ? "on" : ""}" data-act="addmode" data-m="done" data-day="${day || ""}">✅ Ja fet</button>
      </div>
      <div class="seg">${(mode === "plan" ? WHO_ALL : WHO_ALL).map((p) => `<button class="${who === p ? "on" : ""}" data-act="addwho" data-who="${p}" data-day="${day || ""}">${p}</button>`).join("")}</div>
    </div>
    <input class="field search" id="addsearch" placeholder="Busca o escriu una tasca nova…" autocomplete="off">
    <div class="menu" id="addlist">
      ${tasks.map((t) => `<button data-act="addpick" data-id="${t.id}" data-day="${day || ""}" data-name="${esc(norm(t.name))}"><span style="flex:1">${esc(t.name)}</span><span class="pts">${fmtPts(taskPts(t))}</span></button>`).join("")}
      <button data-act="addcustom" data-day="${day || ""}" id="addcustom" style="display:none">＋ <span id="addcustomlbl"></span></button>
    </div>`);
  const input = document.getElementById("addsearch");
  input.addEventListener("input", () => {
    const q = norm(input.value);
    document.querySelectorAll("#addlist [data-act=addpick]").forEach((b) => (b.style.display = b.dataset.name.includes(q) ? "" : "none"));
    const exact = S.data.tasks.some((t) => norm(t.name) === q);
    document.getElementById("addcustom").style.display = q && !exact ? "" : "none";
    document.getElementById("addcustomlbl").textContent = `“${input.value.trim()}” (1 p, sense catàleg)`;
  });
  if (window.innerWidth > 700) input.focus();
}

function doAdd(day, task, name) {
  const W = S.cur;
  const who = S.addWho || S.me || "Robert";
  if ((S.addMode || "plan") === "plan") {
    addPlan({ taskId: task?.id || null, name, who, date: day || W.first, anyDay: !day });
  } else {
    const d = day || logDateFor({ date: null }, W);
    logTask({ taskId: task?.id || null, name, who, date: d > today() ? today() : d, points: task ? taskPts(task) : 1 });
  }
  closeSheet();
}

// ───────────── accions ─────────────
const ACT = {
  me: (d) => { S.me = d.who; localStorage.setItem("me", d.who); S.logWho = null; render(); },
  tab: (d) => { S.tab = d.tab; localStorage.setItem("tab", d.tab); render(); window.scrollTo(0, 0); },
  wk: (d) => { S.week = +d.d === 0 ? mondayOf(new Date()) : addDays(S.week, +d.d); render(); },
  month: (d) => { S.month = d.m; render(); },
  close: (d, el, e) => { if (e.target === el) closeSheet(); },
  pin: () => { S.pin = document.getElementById("pin").value.trim(); localStorage.setItem("pin", S.pin); S.needPin = false; document.getElementById("app").innerHTML = `<div class="loading">Carregant…</div>`; load(); },

  item: (d) => { const it = S.cur.items.find((i) => i.key === d.key); if (it) itemSheet(it); },
  extra: (d) => {
    const e = S.data.log.find((x) => x.id === d.id);
    sheet(`<h4>${esc(e.name)}</h4><div class="sub">Fet per ${esc(e.who)} el ${short(e.date)} · tasca extra (no planificada) · +${fmtPts(logPts(e))}</div>
      <div class="menu"><button data-act="dellog" data-id="${esc(e.id)}">↩️ Desfer (esborrar el registre)</button></div>`);
  },
  done: (d) => {
    const it = S.cur.items.find((i) => i.key === d.key);
    closeSheet();
    logTask({ taskId: it.taskId, name: it.name, who: d.who, date: d.date, points: it.points });
  },
  dellog: (d) => { closeSheet(); deleteLog(d.id); },
  unplan: (d) => { closeSheet(); removePlan(d.id); },
  reassign: (d) => {
    const it = S.cur.items.find((i) => i.key === d.key);
    closeSheet();
    const p = S.data.plan.find((x) => x.id === it.planId);
    removePlan(it.planId, true);
    addPlan({ ...p, who: d.who });
  },
  comp: (d) => {
    const t = taskById(d.id), W = S.cur, now = today();
    const day = now >= W.first && now <= W.last ? now : W.first;
    sheet(`<h4>${esc(t.name)}</h4><div class="sub">Per compensar punts · ${fmtPts(taskPts(t))}</div><div class="menu">
      <button data-act="compplan" data-id="${t.id}" data-who="${d.who}" data-day="${day}">🗓️ Planificar-la per a ${esc(d.who)} (${short(day)})</button>
      <button data-act="compplan" data-id="${t.id}" data-who="${d.who}" data-day="">🗓️ Planificar-la qualsevol dia</button>
      <button data-act="compdone" data-id="${t.id}" data-who="${d.who}" data-day="${now > W.last ? W.last : now < W.first ? W.first : now}">✅ Ja l'ha fet ${esc(d.who)}</button>
    </div>`);
  },
  compplan: (d) => { const t = taskById(d.id); closeSheet(); addPlan({ taskId: t.id, name: t.name, who: d.who, date: d.day || S.cur.first, anyDay: !d.day }); },
  compdone: (d) => { const t = taskById(d.id); closeSheet(); logTask({ taskId: t.id, name: t.name, who: d.who, date: d.day, points: taskPts(t) }); },

  add: (d) => { S.addMode = "plan"; S.addWho = null; addSheet(d.day || null); },
  addmode: (d) => { S.addMode = d.m; addSheet(d.day || null); },
  addwho: (d) => { S.addWho = d.who; addSheet(d.day || null); },
  addpick: (d) => { const t = taskById(d.id); doAdd(d.day || null, t, t.name); },
  addcustom: (d) => { const n = document.getElementById("addsearch").value.trim(); if (n) doAdd(d.day || null, null, n); },

  logwho: (d) => { S.logWho = d.who; render(); },
  quicklog: (d) => {
    const t = taskById(d.id);
    const date = document.getElementById("logdate").value || today();
    const note = document.getElementById("lognote").value.trim();
    S.logDate = date;
    logTask({ taskId: t.id, name: t.name, who: S.logWho || S.me || "Robert", date, points: taskPts(t), note });
  },
  customlog: () => {
    const name = document.getElementById("custname").value.trim();
    if (!name) return toast("Escriu què has fet");
    const date = document.getElementById("logdate").value || today();
    const pts = Number(document.getElementById("custpts").value) || 0;
    const note = document.getElementById("lognote").value.trim();
    logTask({ taskId: null, name, who: S.logWho || S.me || "Robert", date, points: pts, note });
  },

  day: (d) => {
    const t = taskById(d.id);
    const days = t.fixedDays.includes(d.d) ? t.fixedDays.filter((x) => x !== d.d) : DAYS.filter((x) => x === d.d || t.fixedDays.includes(x));
    patchTask(t.id, { fixedDays: days });
  },
  newtask: () => {
    const name = document.getElementById("newname").value.trim();
    if (!name) return toast("Escriu el nom");
    const category = document.getElementById("newcat").value;
    const points = Number(document.getElementById("newpts").value) || 1;
    const id = tmpId();
    mutate(
      (dd) => dd.tasks.push({ id, name, category, points, fixedWho: null, fixedDays: [] }),
      () => api("POST", "task", { name, category, points }),
      `Tasca “${name}” creada`
    );
  },
};

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el.dataset, el, e);
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-chg]");
  if (el) {
    const v = el.value;
    if (el.dataset.chg === "points") patchTask(el.dataset.id, { points: v === "" ? null : Number(v) });
    if (el.dataset.chg === "fixedWho") patchTask(el.dataset.id, { fixedWho: v || null });
  }
  if (e.target.id === "logdate") S.logDate = e.target.value;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  if (e.key === "Enter" && e.target.id === "pin") ACT.pin();
  if (e.key === "Enter" && e.target.id === "addsearch") {
    const vis = [...document.querySelectorAll("#addlist button")].find((b) => b.style.display !== "none");
    vis?.click();
  }
});

// ───────────── toast ─────────────
let toastTimer;
function toast(msg, undo) {
  const el = document.getElementById("toast");
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button id="undo">Desfer</button>` : ""}`;
  el.classList.add("show");
  if (undo) document.getElementById("undo").onclick = () => { el.classList.remove("show"); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4500);
}
function saving(on) {
  let el = document.querySelector(".saving");
  if (on && !el) { el = document.createElement("div"); el.className = "saving"; el.textContent = "Desant a Notion…"; document.body.appendChild(el); }
  if (!on && el) el.remove();
}

// Recarrega quan es torna a l'app (p. ex. l'Emma ha registrat alguna cosa des del seu mòbil)
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.pending === 0) load(); });

load();
