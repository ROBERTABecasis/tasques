// 🏠 Tasques de la llar — planificació SETMANAL + registre + marcador
// Les tasques s'assignen a una persona per a la setmana (no a un dia).
// Quan es fan, es marquen com a fetes triant el dia. Dades: Notion (via /api).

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
  sheet: null, // estat del full obert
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
const dayIdx = (s) => (parse(s).getDay() + 6) % 7;
function short(s) { return `${DAYS[dayIdx(s)].toLowerCase()} ${parse(s).getDate()}`; }
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").trim().toLowerCase();
const tagFor = (who) => `<span class="tag ${who === "Els dos" ? "both" : esc(who)}">${esc(who)}</span>`;
const fmtPts = (n) => (Number.isInteger(n) ? n : n.toFixed(1)) + " p";
const sum = (a) => a.reduce((x, y) => x + y, 0);
const taskById = (id) => S.data.tasks.find((t) => t.id === id);
const taskByName = (n) => S.data.tasks.find((t) => norm(t.name) === norm(n));
const taskPts = (t) => (t && typeof t.points === "number" ? t.points : 1);
const logPts = (e) => (typeof e.points === "number" ? e.points : taskPts(taskById(e.taskId) || taskByName(e.name)));
const rotationWho = (weekStart) => (isoWeek(weekStart) % 2 === 0 ? "Robert" : "Emma");
// Registres d'una tasca dins la setmana d'una data
function weekLogsOf(task, date) {
  const a = iso(mondayOf(parse(date))), b = iso(addDays(mondayOf(parse(date)), 6));
  return S.data.log.filter((e) => e.date >= a && e.date <= b && ((e.taskId && e.taskId === task.id) || norm(e.name) === norm(task.name)));
}
// Si la tasca ja ha arribat al "màxim per setmana" la setmana de `date`, retorna'n els registres
function limitHit(task, date) {
  if (!task?.maxWeek) return null;
  const l = weekLogsOf(task, date);
  return l.length >= task.maxWeek ? l : null;
}
function limitMsg(task, hit) {
  return task.maxWeek === 1
    ? `ja feta aquesta setmana (${short(hit[0].date)} · ${hit[0].who})`
    : `ja s'ha fet ${task.maxWeek} cops aquesta setmana (el màxim)`;
}
const fits = (asgWho, logWho) => logWho === asgWho || logWho === "Els dos" || asgWho === "Els dos";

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
    if (S.pending === 0) { S.data = d; S.needPin = false; render(); refreshSheet(); ensureSplit(); }
  } catch (e) {
    if (!S.data && !S.needPin) document.getElementById("app").innerHTML = `<div class="empty">No s'han pogut carregar les dades.<br><small>${esc(e.message)}</small></div>`;
  }
}

// Canvi optimista: s'aplica en local, es desa a Notion i es torna a carregar
async function mutate(local, remote, msg, undo) {
  local(S.data); render(); refreshSheet();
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
  const t = taskById(taskId) || taskByName(name);
  const hit = limitHit(t, date);
  if (hit) return toast(`🚫 ${name}: ${limitMsg(t, hit)}`);
  const id = tmpId();
  return mutate(
    (d) => d.log.unshift({ id, taskId, name, who, date, points, note }),
    () => api("POST", "log", { taskId, name, who, date, points, note }),
    silent ? null : `✓ ${name} · ${who} · ${short(date)}`,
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
function addPlan({ taskId, name, who, week, times }, silent) {
  const max = (taskById(taskId) || taskByName(name))?.maxWeek;
  if (max) times = Math.min(times, max);
  const id = tmpId();
  return mutate(
    (d) => d.plan.push({ id, taskId, name, who, week, times }),
    () => api("POST", "plan", { taskId, name, who, week, times }),
    silent ? null : `🗓️ ${name} → ${who}${times > 1 ? ` (${times} vegades)` : ""}`,
    (r) => removePlan(r.id, true)
  );
}
function removePlan(id, silent) {
  return mutate(
    (d) => { d.plan = d.plan.filter((x) => x.id !== id); },
    () => api("DELETE", "plan?id=" + encodeURIComponent(id)),
    silent ? null : "Tret de la setmana"
  );
}
function patchPlan(id, changes, msg) {
  return mutate(
    (d) => { const p = d.plan.find((x) => x.id === id); if (p) Object.assign(p, changes); },
    () => api("PATCH", "plan", { id, ...changes }),
    msg
  );
}
// Canvi sobre una tasca de la setmana. Si és fixa, es crea una entrada "a mà" que mana només aquesta setmana.
function overrideAsg(a, changes, msg) {
  if (a.planId) return patchPlan(a.planId, changes, msg);
  const entry = { taskId: a.taskId, name: a.name, who: a.who, week: S.cur.first, times: a.times, ...changes };
  const id = tmpId();
  return mutate((d) => d.plan.push({ id, ...entry }), () => api("POST", "plan", entry), msg);
}
const whoLabel = (w) => (w === "Els dos" ? "tots dos" : w);
const moveAsg = (a, who) => overrideAsg(a, { who }, `🔁 ${a.name} → ${whoLabel(who)}`);
const setTimes = (a, n) => overrideAsg(a, { times: n });
function removeAsg(a) {
  if (a.planId && !a.auto) return removePlan(a.planId);
  return overrideAsg(a, { times: 0 }, `${a.name}: treta d'aquesta setmana`);
}
// Vegades per defecte d'una tasca a la setmana (llit/caques 7, compra 2, la resta 1)
const freqTimes = (t) => Math.min({ Diari: 7, "Cada 2-3 dies": 3 }[t.freq] || (t.maxWeek > 1 ? t.maxWeek : 1), t.maxWeek || 99);
const defaultTimes = (t) => (t ? Math.min(t.fixedTimes || freqTimes(t), t.maxWeek || 99) : 1);
function deleteTask(id) {
  const t = taskById(id);
  return mutate(
    (d) => { d.tasks = d.tasks.filter((x) => x.id !== id); },
    () => api("DELETE", "task?id=" + encodeURIComponent(id)),
    `🗑️ “${t.name}” esborrada (és a la paperera de Notion)`
  );
}

// ───────────── repartiment automàtic ─────────────
// Les tasques amb "De qui" = Repartir es reparteixen cada setmana en dos paquets amb els mateixos punts.
// El repartiment es desa a Notion (Planificació, Auto = sí) i després es pot canviar a mà.
const autoTasks = () => S.data.tasks.filter((t) => t.fixedWho === "Repartir");
const weekTimes = (t) => Math.min(t.fixedTimes || 1, t.maxWeek || 99);

const entryTask = (p) => taskById(p.taskId) || taskByName(p.name);
const sameTask = (p, t) => (p.taskId && p.taskId === t.id) || norm(p.name) === norm(t.name);
// Entrades posades a mà aquesta setmana per a tasques que són "Repartir"
const manualAutoEntries = (wk) => S.data.plan.filter((p) => p.week === wk && !p.auto && entryTask(p)?.fixedWho === "Repartir");

function proposeSplit(start, replaceManual = false) {
  const wk = iso(start), prevWk = iso(addDays(start, -7));
  const load = { Robert: 0, Emma: 0 };
  const add = (who, w) => { for (const P of PEOPLE) if (who === P || who === "Els dos") load[P] += w; };
  const skipManual = new Set(replaceManual ? manualAutoEntries(wk).map((p) => p.id) : []);
  const manualOf = (t) => S.data.plan.some((p) => p.week === wk && !p.auto && !skipManual.has(p.id) && sameTask(p, t));
  // Punts que ja té cadascú: tasques fixes + planificades a mà aquesta setmana
  for (const t of S.data.tasks) {
    if (!t.fixedWho || t.fixedWho === "Repartir" || manualOf(t)) continue;
    add(t.fixedWho === "Rotació" ? rotationWho(start) : t.fixedWho, taskPts(t) * weekTimes(t));
  }
  for (const p of S.data.plan) if (p.week === wk && !p.auto && !skipManual.has(p.id)) add(p.who, taskPts(entryTask(p)) * (p.times ?? 1));

  const lastWho = (t) => S.data.plan.find((p) => p.week === prevWk && p.auto && (p.taskId === t.id || norm(p.name) === norm(t.name)))?.who;
  const firstPick = rotationWho(start); // en cas d'empat, alterna cada setmana
  // les que ja estan planificades a mà aquesta setmana no es tornen a repartir
  const items = autoTasks()
    .filter((t) => !manualOf(t))
    .map((t) => ({ t, times: weekTimes(t), w: taskPts(t) * weekTimes(t) }))
    .sort((a, b) => b.w - a.w || a.t.name.localeCompare(b.t.name))
    .map(({ t, times, w }) => {
      // qui en porta menys; si la setmana passada ja la va fer, una mica de penalització perquè vagi variant
      const score = (P) => load[P] + (lastWho(t) === P ? w * 0.6 : 0) + (P === firstPick ? 0 : 0.01);
      const who = score("Robert") <= score("Emma") ? "Robert" : "Emma";
      load[who] += w;
      return { taskId: t.id, name: t.name, who, times };
    });
  items.load = load;
  return items;
}

function saveSplit(start, replace, replaceManual) {
  const week = iso(start);
  const items = proposeSplit(start, replaceManual);
  const removeIds = replaceManual ? manualAutoEntries(week).map((p) => p.id) : [];
  S.splitting = week;
  return mutate(
    (d) => {
      d.plan = d.plan.filter((p) => !(replace && p.week === week && p.auto) && !removeIds.includes(p.id));
      for (const it of items) d.plan.push({ id: tmpId(), ...it, week, auto: true });
    },
    () => api("POST", "plan", { week, auto: true, items: items.slice(), replace: !!replace, removeIds }).finally(() => { S.splitting = null; }),
    replace ? "🎲 Setmana repartida de nou" : "🎲 Tasques de la setmana repartides"
  );
}

// Si la setmana actual (o una de futura) encara no té repartiment, el fa sol
const autoTried = new Set();
function ensureSplit() {
  const week = iso(S.week);
  if (!S.data || S.pending || autoTried.has(week) || !autoTasks().length) return;
  if (S.sheet?.type === "split") return; // s'està configurant: espera que premin "Repartir ara"
  if (week < iso(mondayOf(new Date()))) return;
  if (S.data.plan.some((p) => p.week === week && p.auto)) return;
  if (S.data.warnings?.some((w) => w.startsWith("plan:"))) return;
  autoTried.add(week);
  if (!proposeSplit(S.week).length) return; // tot ja planificat a mà
  saveSplit(S.week, false);
}

function patchTask(id, changes) {
  return mutate(
    (d) => Object.assign(d.tasks.find((t) => t.id === id), changes),
    () => api("PATCH", "task", { id, ...changes })
  );
}

// ───────────── càlcul de la setmana ─────────────
// Assignació = (tasca, persona, cops). Els registres de la setmana omplen els "cops".
function computeWeek(start) {
  const days = [...Array(7)].map((_, i) => iso(addDays(start, i)));
  const first = days[0], last = days[6], now = today();
  const inWeek = (d) => d >= first && d <= last;
  const asg = [];

  for (const t of S.data.tasks) {
    if (!t.fixedWho || t.fixedWho === "Repartir") continue;
    // Si aquesta setmana ja s'ha planificat a mà, mana la planificació
    if (S.data.plan.some((p) => inWeek(p.week) && !p.auto && ((p.taskId && p.taskId === t.id) || norm(p.name) === norm(t.name)))) continue;
    const rotation = t.fixedWho === "Rotació";
    asg.push({ key: `fix:${t.id}`, fixed: true, rotation, taskId: t.id, name: t.name, who: rotation ? rotationWho(start) : t.fixedWho, times: t.fixedTimes || 1 });
  }
  for (const p of S.data.plan) {
    if (!inWeek(p.week) || (p.times ?? 1) === 0) continue; // 0 vegades = treta d'aquesta setmana
    const t = taskById(p.taskId) || taskByName(p.name);
    asg.push({ key: p.id, planId: p.id, auto: !!p.auto, taskId: t?.id || p.taskId, name: p.name, who: p.who, times: p.times ?? 1 });
  }
  for (const a of asg) {
    const t = taskById(a.taskId) || taskByName(a.name);
    a.points = taskPts(t); a.done = [];
    if (t?.maxWeek) a.times = Math.min(a.times, t.maxWeek);
  }

  const logs = S.data.log.filter((e) => inWeek(e.date)).map((e) => ({ ...e, pts: logPts(e), used: false })).sort((a, b) => a.date.localeCompare(b.date));
  const same = (a, e) => (a.taskId && e.taskId === a.taskId) || norm(e.name) === norm(a.name);

  // 1a passada: registres de la persona a qui tocava. 2a: registres de l'altre (= l'ha cobert).
  for (const pass of [true, false]) {
    for (const a of asg) {
      for (const e of logs) {
        if (a.done.length >= a.times) break;
        if (!e.used && same(a, e) && fits(a.who, e.who) === pass) { e.used = true; a.done.push(e); }
      }
    }
  }
  for (const a of asg) {
    a.covered = a.done.filter((e) => !fits(a.who, e.who));
    a.left = a.times - a.done.length;
    a.complete = a.left === 0;
    a.missed = !a.complete && last < now;
  }
  const extras = logs.filter((e) => !e.used);

  const stats = {};
  for (const P of PEOPLE) {
    const mine = (w) => w === P || w === "Els dos";
    const myAsg = asg.filter((a) => mine(a.who));
    const coveredBy = asg.flatMap((a) => a.covered.filter((e) => e.who === P).map((e) => ({ ...e, forWho: a.who })));
    const myExtras = extras.filter((e) => e.who === P);
    stats[P] = {
      earned: sum(logs.filter((e) => mine(e.who)).map((e) => e.pts)),
      planned: sum(myAsg.map((a) => a.points * a.times)),
      slots: sum(myAsg.map((a) => a.times)),
      slotsDone: sum(myAsg.map((a) => a.done.filter((e) => fits(a.who, e.who)).length)),
      left: myAsg.filter((a) => a.left > 0),
      coveredBy, // tasques d'altres que ha fet P
      myExtras,
      extraPts: sum(coveredBy.map((e) => e.pts)) + sum(myExtras.map((e) => e.pts)),
    };
  }
  // Saldo net: qui ha fet menys "de més" (cobrir l'altre + extres) deu la diferència
  for (const P of PEOPLE) stats[P].balance = stats[P].extraPts - stats[other(P)].extraPts;
  return { start, days, first, last, asg, extras, logs, stats };
}

// Dia per defecte per marcar una tasca: avui si és dins la setmana; si la setmana ja ha passat, diumenge
function defaultDay(W) {
  const now = today();
  return now < W.first ? W.first : now > W.last ? W.last : now;
}

// Suggeriments per compensar punts
function suggestions(owed, W) {
  const busy = new Set(W.asg.filter((a) => !a.complete).map((a) => a.taskId));
  const doneIds = new Set(W.logs.map((e) => e.taskId).filter(Boolean));
  return S.data.tasks
    .filter((t) => !busy.has(t.id) && !doneIds.has(t.id))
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
      ${S.data.tasks.some((t) => t.fixedWho === "Rotació") ? `<div class="prop" title="Les tasques fixes amb 'Rotació' van alternant: una setmana Robert, la següent Emma">🔄 Tasques en rotació aquesta setmana: ${tagFor(rotationWho(S.week))}</div>` : ""}
    </div>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${S.tab === k ? "on" : ""}" data-act="tab" data-tab="${k}">${l}</button>`).join("")}</div>
    ${body()}
  </div>`;
}

function pinView() {
  return `<div class="pin-box">
    <div class="page-icon">🔒</div>
    <div style="color:var(--muted)">Introdueix el PIN de casa</div>
    <input id="pin" class="field" type="password" inputmode="numeric" autocomplete="off">
    <button class="btn primary" data-act="pin">Entrar</button>
  </div>`;
}

// ── Setmana ──
function weekView() {
  const W = (S.cur = computeWeek(S.week));
  const s = parse(W.first), e = parse(W.last);
  const label = s.getMonth() === e.getMonth()
    ? `${s.getDate()} – ${e.getDate()} ${MONTHS[e.getMonth()]}`
    : `${s.getDate()} ${MONTHS[s.getMonth()]} – ${e.getDate()} ${MONTHS[e.getMonth()]}`;
  const isThis = iso(S.week) === iso(mondayOf(new Date()));
  const order = S.me ? [S.me, other(S.me)] : PEOPLE;
  const both = W.asg.filter((a) => a.who === "Els dos");

  return `
  <div class="weeknav">
    <button class="icon-btn" data-act="wk" data-d="-7" title="Setmana anterior">‹</button>
    <h2>Setmana ${isoWeek(S.week)} · ${label}</h2>
    <button class="icon-btn" data-act="wk" data-d="7" title="Setmana següent">›</button>
    ${isThis ? "" : `<button class="btn" data-act="wk" data-d="0">Aquesta setmana</button>`}
    ${W.first >= iso(mondayOf(new Date())) ? `<button class="btn" data-act="split" style="margin-left:auto">🎲 Repartir</button>` : ""}
  </div>
  ${S.splitting === W.first ? `<div class="callout"><div class="ci">🎲</div><div class="cb">Repartint les tasques de la setmana…</div></div>` : ""}
  <div class="scores">${PEOPLE.map((P) => scoreCard(P, W)).join("")}</div>
  ${callouts(W)}
  <div class="people">
    ${order.map((P) => personCol(P, W.asg.filter((a) => a.who === P), W)).join("")}
    ${both.length ? personCol("Els dos", both, W) : ""}
  </div>
  ${timeline(W)}`;
}

function scoreCard(P, W) {
  const st = W.stats[P];
  const pct = st.planned ? Math.min(100, (st.earned / st.planned) * 100) : st.earned ? 100 : 0;
  let line = `<b>${st.slotsDone}/${st.slots}</b> fetes`;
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
    out += `<div class="callout warn"><div class="ci">⚠️</div><div class="cb">La integració de Notion no té accés a <b>🗓️ Planificació setmanal</b>: les fixes i el registre funcionen, però no es pot afegir tasques a la setmana.</div></div>`;
  const order = S.me ? [S.me, other(S.me)] : PEOPLE;
  for (const P of order) {
    const st = W.stats[P];
    if (st.balance >= 0) continue;
    const owed = -st.balance, you = P === S.me, by = other(P);
    const byName = you ? (by === "Emma" ? "L'Emma" : "En Robert") : by;
    const cov = W.stats[by].coveredBy.map((e) => `<b>${esc(e.name)}</b>`);
    const ext = W.stats[by].myExtras.map((e) => `<b>${esc(e.name)}</b>`);
    const what = [
      cov.length ? `${you ? "t'ha cobert" : `ha cobert a ${P}`} ${[...new Set(cov)].join(", ")}` : "",
      ext.length ? `ha fet de més ${[...new Set(ext)].join(", ")}` : "",
    ].filter(Boolean).join(" i ");
    out += `<div class="callout warn"><div class="ci">💡</div><div class="cb">
      ${byName} ${what}. ${you ? "Et toca" : `A ${P} li toca`} compensar <b>${fmtPts(owed)}</b> — tria una tasca:
      <div class="suggest">${suggestions(owed, W).map((t) => `<button class="chip" data-act="comp" data-id="${t.id}" data-who="${P}">${esc(t.name)} <span class="pts">${fmtPts(taskPts(t))}</span></button>`).join("")}</div>
    </div></div>`;
  }
  return out;
}

function personCol(P, list, W) {
  list = list.slice().sort((a, b) => (a.complete - b.complete) || a.name.localeCompare(b.name));
  const left = sum(list.map((a) => a.left));
  const editing = S.editCol === P;
  return `<div class="pcol ${editing ? "editing" : ""}" data-who="${P}">
    <div class="pcol-h"><span class="dot" style="background:${COLOR[P]}"></span>${P === "Els dos" ? "Tots dos" : P}
      <span class="pcol-n">${left ? `${left} pendent${left > 1 ? "s" : ""}` : list.length ? "tot fet ✨" : ""}</span>
      ${list.length ? `<button class="btn mini ${editing ? "primary" : ""}" data-act="editcol" data-who="${P}">${editing ? "Fet" : "✏️ Editar"}</button>` : ""}</div>
    ${list.map((a) => asgRow(a, editing)).join("") || `<div class="pcol-empty">Res assignat aquesta setmana</div>`}
    ${P !== "Els dos" ? `<button class="add" data-act="add" data-who="${P}">＋ Afegir tasca a la setmana</button>` : ""}
  </div>`;
}

function asgRow(a, editing) {
  const many = a.times > 1;
  const maxT = (taskById(a.taskId) || taskByName(a.name))?.maxWeek || 14;
  const allCovered = a.complete && a.covered.length === a.done.length;
  const box = allCovered ? "↪" : a.complete ? "✓" : many ? `${a.done.length}` : "";
  const pills = a.done.map((e) => fits(a.who, e.who)
    ? `<span class="tag gray">✓ ${short(e.date)}${e.who !== a.who ? " · " + esc(e.who) : ""}</span>`
    : `<span class="tag yel">↪ ${esc(e.who)} · ${short(e.date)}</span>`).join("");
  const dots = many ? `<span class="dots">${Array.from({ length: a.times }, (_, i) => {
    const e = a.done[i];
    return `<i class="${e ? (fits(a.who, e.who) ? "on" : "cov") : ""}"></i>`;
  }).join("")}</span><span class="pts">${a.done.length}/${a.times}</span>` : "";
  const right = editing
    ? `${many || maxT > 1 ? `<span class="stepper"><button class="icon-btn" data-act="atimes" data-key="${esc(a.key)}" data-d="-1" ${a.times <= 1 ? "disabled" : ""}>−</button><b>${a.times}</b><button class="icon-btn" data-act="atimes" data-key="${esc(a.key)}" data-d="1" ${a.times >= maxT ? "disabled" : ""}>+</button></span>` : ""}
       <button class="icon-btn rm" data-act="rmasg" data-key="${esc(a.key)}" title="Treure d'aquesta setmana">✕</button>`
    : "";
  return `<div class="asg ${a.complete ? "done" : ""} ${allCovered ? "covered" : ""} ${a.missed ? "missed" : ""} ${editing ? "editing" : ""}" ${editing ? "" : `data-act="asg"`} data-key="${esc(a.key)}">
    <span class="handle" title="Arrossega-la a l'altra persona">⠿</span>
    <span class="box ${many && !a.complete ? "count" : ""}">${box}</span>
    <div class="body">
      <div class="nm">${esc(a.name)}</div>
      <div class="sub">${dots}${pills}${a.missed ? `<span class="tag red">${a.left} sense fer</span>` : ""}</div>
    </div>
    ${editing ? `<div class="right edit">${right}</div>` : `<div class="right">
      <span class="pts">${fmtPts(a.points)}${many ? " ×" + a.times : ""}</span>
      ${a.fixed ? `<span class="pts" title="${a.rotation ? "Rotació" : "Fixa"}">${a.rotation ? "🔄" : "📌"}</span>` : a.auto ? `<span class="pts" title="Repartiment automàtic">🎲</span>` : ""}
    </div>`}
  </div>`;
}

function timeline(W) {
  const byDay = W.days.map((d) => ({ d, logs: W.logs.filter((e) => e.date === d) }));
  return `<div class="section">
    <h3 style="display:flex;justify-content:space-between;align-items:center">📅 Fet aquesta setmana
      <button class="btn" data-act="extra">＋ Registrar una altra cosa</button></h3>
    <div class="timeline">${byDay.map(({ d, logs }) => `
      <div class="tl-day ${d === today() ? "today" : ""} ${d > today() ? "future" : ""}">
        <div class="tl-d">${DAYS[dayIdx(d)]} <span>${parse(d).getDate()}</span></div>
        <div class="tl-items">${logs.map((e) => `<button class="tl-item" data-act="logitem" data-id="${esc(e.id)}"><span class="ldot" style="background:${COLOR[e.who] || "#999"}"></span>${esc(e.name)}${e.used ? "" : ` <span class="pts">extra</span>`}</button>`).join("") || `<span class="tl-none">—</span>`}</div>
      </div>`).join("")}
    </div>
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
      <div class="grid-tasks">${byCat[c].sort((a, b) => a.name.localeCompare(b.name)).map((t) => {
        const hit = limitHit(t, date);
        const used = t.maxWeek ? weekLogsOf(t, date).length : 0;
        return `
        <button class="tbtn" data-act="quicklog" data-id="${t.id}" ${hit ? "disabled" : ""}>
          <span>${esc(t.name)}<br><span class="sub">${hit ? limitMsg(t, hit) : `${t.lastDone ? `últim: ${short(t.lastDone)} · ${esc(t.lastWho || "")}` : "mai"}${t.maxWeek ? ` · ${used}/${t.maxWeek} setm.` : ""}`}</span></span>
          <span class="pts">${fmtPts(taskPts(t))}</span>
        </button>`;
      }).join("")}</div>`).join("")}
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
  const W = computeWeek(mondayOf(new Date()));
  const WHO_OPTS = [["", "—"], ["Robert", "Robert"], ["Emma", "Emma"], ["Repartir", "🎲 Repartir"], ["Rotació", "🔄 Rotació"], ["Els dos", "Tots dos"]];
  return `
  <div class="callout"><div class="ci">⚙️</div><div class="cb">
    <b>De qui</b>: <b>Robert</b>/<b>Emma</b>/<b>Tots dos</b> = sempre de la mateixa persona ·
    <b>🎲 Repartir</b> = l'app la reparteix cada setmana perquè els dos tingueu els mateixos punts ·
    <b>🔄 Rotació</b> = alterna cada setmana · <b>—</b> = no surt a la setmana (es pot fer igualment com a extra).<br>
    <b>Vegades/setm.</b> quantes vegades toca · <b>Màx/setm.</b> quantes es poden fer com a màxim (buit = sense límit).
    Per repartir ara mateix, a 🗓️ Setmana → <b>🎲 Repartir</b>.
    <div style="margin-top:6px;color:var(--muted)">Aquesta setmana: Robert <b>${fmtPts(W.stats.Robert.planned)}</b> · Emma <b>${fmtPts(W.stats.Emma.planned)}</b></div>
  </div></div>
  <div class="table-wrap"><table class="table">
    <thead><tr><th>Tasca</th><th>Categoria</th><th>Punts</th><th>De qui</th><th>Vegades/setm.</th><th title="Quants cops es pot fer com a màxim cada setmana (buit = sense límit)">Màx/setm.</th><th>Última</th><th></th></tr></thead>
    <tbody>${list.map((t) => `<tr>
      <td><input class="field name-input" value="${esc(t.name)}" data-chg="name" data-id="${t.id}"></td>
      <td><select class="field" data-chg="category" data-id="${t.id}">${CATEGORIES.map((c) => `<option ${t.category === c ? "selected" : ""}>${c}</option>`).join("")}</select></td>
      <td><input class="field" type="number" min="0" max="20" step="0.5" value="${t.points ?? ""}" data-chg="points" data-id="${t.id}"></td>
      <td><select class="field" data-chg="fixedWho" data-id="${t.id}">
        ${WHO_OPTS.map(([v, l]) => `<option value="${v}" ${(t.fixedWho || "") === v ? "selected" : ""}>${l}</option>`).join("")}
      </select></td>
      <td><input class="field" type="number" min="1" max="${t.maxWeek || 14}" step="1" value="${t.fixedWho ? Math.min(t.fixedTimes || 1, t.maxWeek || 14) : ""}" data-chg="fixedTimes" data-id="${t.id}" ${t.fixedWho ? "" : "disabled style='opacity:.35'"}></td>
      <td><input class="field" type="number" min="1" max="14" step="1" placeholder="—" value="${t.maxWeek ?? ""}" data-chg="maxWeek" data-id="${t.id}"></td>
      <td style="color:var(--faint);font-size:12px;white-space:nowrap">${t.lastDone ? `${short(t.lastDone)} · ${esc(t.lastWho || "")}` : "—"}</td>
      <td><button class="icon-btn" data-act="deltask" data-id="${t.id}" title="Esborrar la tasca">🗑️</button></td>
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
// S.sheet = {type, ...}; es redibuixa amb refreshSheet() quan canvien les dades o les opcions
function openSheet(state) { S.sheet = state; refreshSheet(); }
function closeSheet() { S.sheet = null; document.getElementById("sheet-root").innerHTML = ""; }
function refreshSheet() {
  const st = S.sheet;
  if (!st) return;
  if (S.tab === "week") S.cur = computeWeek(S.week);
  const html = { asg: asgSheet, pick: pickSheet, logitem: logItemSheet, split: splitSheet }[st.type]?.(st);
  if (html == null) return closeSheet();
  const root = document.getElementById("sheet-root");
  const prevSearch = root.querySelector("#search")?.value;
  root.innerHTML = `<div class="overlay" data-act="close"><div class="sheet">${html}</div></div>`;
  const input = root.querySelector("#search");
  if (input) {
    if (prevSearch) { input.value = prevSearch; filterPick(); }
    input.addEventListener("input", filterPick);
    if (window.innerWidth > 700 && !st.focused) { input.focus(); st.focused = true; }
  }
}

function dayChips(st, W) {
  const now = today();
  return `<div class="daychips">${W.days.map((d, i) => `
    <button class="${st.day === d ? "on" : ""}" data-act="sday" data-d="${d}" ${d > now ? "disabled" : ""}>
      ${DAYS[i]}<b>${parse(d).getDate()}</b></button>`).join("")}</div>`;
}
function whoSeg(st, opts = WHO_ALL) {
  return `<div class="seg">${opts.map((p) => `<button class="${st.who === p ? "on" : ""}" data-act="swho" data-who="${p}">${p === "Els dos" ? "Tots dos" : p}</button>`).join("")}</div>`;
}

// Full d'una tasca assignada: marcar-la feta (triant dia i qui) + gestionar-la
function asgSheet(st) {
  const W = S.cur;
  const a = W.asg.find((x) => x.key === st.key);
  if (!a) return null;
  st.day ||= defaultDay(W);
  st.who ||= S.me || (a.who === "Els dos" ? "Robert" : a.who); // per defecte: qui fa servir l'app
  const futureWeek = W.first > today();
  let h = `<h4>${esc(a.name)}</h4>
    <div class="sub">Toca a ${esc(a.who === "Els dos" ? "tots dos" : a.who)} · ${a.times > 1 ? `${a.done.length}/${a.times} vegades · ` : ""}${fmtPts(a.points)}${a.fixed ? (a.rotation ? " · 🔄 rotació" : " · 📌 fixa") : a.auto ? " · 🎲 repartida" : ""}</div>`;
  if (!a.complete && !futureWeek) {
    h += `<div class="sheet-label">Quin dia s'ha fet?</div>${dayChips(st, W)}
      <div class="sheet-label">Qui l'ha fet?</div>${whoSeg(st)}
      <button class="btn primary big-btn" data-act="markdone" data-key="${esc(a.key)}">✓ Marcar com a feta</button>`;
  } else if (futureWeek) {
    h += `<div class="sub">Aquesta setmana encara no ha començat.</div>`;
  }
  if (a.done.length) {
    h += `<div class="sheet-label">Fet</div><div class="menu">${a.done.map((e) => `
      <div class="done-row"><span>${fits(a.who, e.who) ? "✓" : "↪"} ${DAY_NAMES[dayIdx(e.date)]} ${parse(e.date).getDate()} · ${esc(e.who)}</span>
      <button class="icon-btn" data-act="dellog" data-id="${esc(e.id)}" title="Desfer">↩️</button></div>`).join("")}</div>`;
  }
  h += `<div class="menu" style="margin-top:8px"><div class="sep"></div>`;
  if (a.who !== "Els dos") h += `<button data-act="reassign" data-key="${esc(a.key)}" data-who="${other(a.who)}">🔁 Passar-la a ${other(a.who)} aquesta setmana</button>`;
  h += `<button class="danger" data-act="rmasg" data-key="${esc(a.key)}">🗑️ Treure-la d'aquesta setmana</button></div>`;
  if (a.fixed) h += `<div class="sub" style="margin-top:8px">📌 És fixa: aquests canvis només valen per aquesta setmana (per sempre, a ⚙️ Tasques).</div>`;
  return h;
}

// Full per triar una tasca: afegir a la setmana (mode plan) o registrar una cosa feta (mode done)
function pickSheet(st) {
  const W = S.cur;
  if (st.mode === "done") st.day ||= defaultDay(W);
  const tasks = S.data.tasks.slice().sort((a, b) => a.name.localeCompare(b.name));
  const head = st.mode === "plan"
    ? `<h4>Afegir a la setmana de ${esc(st.who)}</h4>
       <div class="form-row" style="margin:10px 0">${whoSeg(st)}</div>`
    : `<h4>Registrar una cosa feta</h4>
       <div class="sheet-label">Quin dia?</div>${dayChips(st, W)}
       <div class="form-row" style="margin:6px 0 10px">${whoSeg(st)}</div>`;
  return `${head}
    <input class="field search" id="search" placeholder="Busca o escriu una tasca nova…" autocomplete="off">
    <div class="menu" id="picklist">
      ${tasks.map((t) => {
        const why = pickBlocked(t, st, W);
        const n = st.mode === "plan" ? defaultTimes(t) : 1;
        return `<button data-act="pickone" data-id="${t.id}" data-name="${esc(norm(t.name))}" ${why ? "disabled" : ""}><span style="flex:1">${esc(t.name)}${n > 1 ? ` <span class="pts">${n} vegades</span>` : ""}</span><span class="pts">${why || fmtPts(taskPts(t))}</span></button>`;
      }).join("")}
      <button data-act="pickcustom" id="pickcustom" style="display:none">＋ <span id="pickcustomlbl"></span></button>
    </div>`;
}
function pickBlocked(t, st, W) {
  if (!t.maxWeek) return "";
  if (st.mode === "done") {
    const hit = limitHit(t, st.day);
    return hit ? (t.maxWeek === 1 ? `ja feta ${short(hit[0].date)}` : `màxim fet`) : "";
  }
  const assigned = sum(W.asg.filter((a) => a.taskId === t.id).map((a) => a.times));
  return assigned >= t.maxWeek ? "ja assignada" : "";
}
function filterPick() {
  const input = document.getElementById("search");
  const q = norm(input.value);
  document.querySelectorAll("#picklist [data-act=pickone]").forEach((b) => (b.style.display = b.dataset.name.includes(q) ? "" : "none"));
  const exact = S.data.tasks.some((t) => norm(t.name) === q);
  document.getElementById("pickcustom").style.display = q && !exact ? "" : "none";
  document.getElementById("pickcustomlbl").textContent = `“${input.value.trim()}” (1 p, sense catàleg)`;
}
function pickDo(task, name) {
  const st = S.sheet, W = S.cur;
  if (st.mode === "plan") addPlan({ taskId: task?.id || null, name, who: st.who, week: W.first, times: defaultTimes(task) });
  else logTask({ taskId: task?.id || null, name, who: st.who, date: st.day, points: task ? taskPts(task) : 1 });
  closeSheet();
}

// Full per triar què es reparteix i fer el repartiment
function splitSheet(st) {
  const start = S.week, wk = iso(start);
  const cands = S.data.tasks.filter((t) => !t.fixedWho || t.fixedWho === "Repartir").sort((a, b) => a.name.localeCompare(b.name));
  const fixed = S.data.tasks.filter((t) => t.fixedWho && t.fixedWho !== "Repartir");
  const manualN = manualAutoEntries(wk).filter((p) => (p.times ?? 1) > 0).length;
  const prop = proposeSplit(start, st.replaceManual);
  const row = (t) => {
    const on = t.fixedWho === "Repartir", n = weekTimes(t), maxT = t.maxWeek || 14;
    const step = on && (n > 1 || freqTimes(t) > 1) && maxT > 1
      ? `<span class="stepper"><button class="icon-btn" data-act="splittimes" data-id="${t.id}" data-d="-1" ${n <= 1 ? "disabled" : ""}>−</button><b>${n}</b><button class="icon-btn" data-act="splittimes" data-id="${t.id}" data-d="1" ${n >= maxT ? "disabled" : ""}>+</button><span class="pts">/setm.</span></span>`
      : "";
    return `<div class="split-row ${on ? "on" : ""}">
      <label><input type="checkbox" class="ck-input" data-act="splittoggle" data-id="${t.id}" ${on ? "checked" : ""}> ${esc(t.name)}</label>
      ${step}<span class="pts">${fmtPts(taskPts(t))}</span></div>`;
  };
  return `<h4>🎲 Repartir la setmana</h4>
    <div class="sub">Marca les tasques que voleu repartir. L'app fa dos paquets amb els mateixos punts, i cada setmana nova ho farà sola. Després podeu moure o treure tasques.</div>
    ${fixed.length ? `<div class="sheet-label">Sempre de la mateixa persona (📌 es canvia a ⚙️ Tasques)</div>
      <div class="fixed-list">${fixed.map((t) => `<span>${esc(t.name)} ${tagFor(t.fixedWho === "Rotació" ? rotationWho(start) : t.fixedWho)}</span>`).join("")}</div>` : ""}
    <div class="sheet-label">Tasques a repartir</div>
    <div class="split-list">${cands.map(row).join("")}</div>
    ${manualN ? `<label class="split-opt"><input type="checkbox" class="ck-input" data-act="splitmanual" ${st.replaceManual ? "checked" : ""}> Repartir també les ${manualN} que heu posat a mà aquesta setmana</label>` : ""}
    <div class="split-preview">Quedaria: ${tagFor("Robert")} <b>${fmtPts(prop.load.Robert)}</b> · ${tagFor("Emma")} <b>${fmtPts(prop.load.Emma)}</b></div>
    <button class="btn primary big-btn" data-act="dosplit" ${prop.length || st.replaceManual ? "" : "disabled"}>🎲 Repartir ara</button>`;
}

function logItemSheet(st) {
  const e = S.data.log.find((x) => x.id === st.id);
  if (!e) return null;
  return `<h4>${esc(e.name)}</h4><div class="sub">${DAY_NAMES[dayIdx(e.date)]} ${parse(e.date).getDate()} · fet per ${esc(e.who)} · ${fmtPts(logPts(e))}${e.note ? ` · ${esc(e.note)}` : ""}</div>
    <div class="menu"><button data-act="dellog" data-id="${esc(e.id)}">↩️ Desfer (esborrar el registre)</button></div>`;
}

// ───────────── accions ─────────────
const ACT = {
  me: (d) => { S.me = d.who; localStorage.setItem("me", d.who); S.logWho = null; render(); },
  tab: (d) => { S.tab = d.tab; localStorage.setItem("tab", d.tab); render(); window.scrollTo(0, 0); },
  wk: (d) => { S.week = +d.d === 0 ? mondayOf(new Date()) : addDays(S.week, +d.d); render(); ensureSplit(); },
  month: (d) => { S.month = d.m; render(); },
  close: (d, el, e) => { if (e.target === el) closeSheet(); },
  pin: () => { S.pin = document.getElementById("pin").value.trim(); localStorage.setItem("pin", S.pin); S.needPin = false; document.getElementById("app").innerHTML = `<div class="loading">Carregant…</div>`; load(); },

  // fulls
  asg: (d) => openSheet({ type: "asg", key: d.key }),
  sday: (d) => { S.sheet.day = d.d; refreshSheet(); },
  swho: (d) => { S.sheet.who = d.who; refreshSheet(); },
  editcol: (d) => { S.editCol = S.editCol === d.who ? null : d.who; render(); },
  atimes: (d) => { const a = S.cur.asg.find((x) => x.key === d.key); if (a) setTimes(a, a.times + +d.d); },
  rmasg: (d) => { const a = S.cur.asg.find((x) => x.key === d.key); closeSheet(); if (a) removeAsg(a); },
  split: () => openSheet({ type: "split", replaceManual: manualAutoEntries(iso(S.week)).length > 0 && !S.data.plan.some((p) => p.week === iso(S.week) && p.auto) }),
  splittoggle: (d, el) => {
    const t = taskById(d.id);
    patchTask(t.id, el.checked ? { fixedWho: "Repartir", fixedTimes: defaultTimes(t) } : { fixedWho: null });
  },
  splittimes: (d) => { const t = taskById(d.id); patchTask(t.id, { fixedTimes: Math.max(1, Math.min(t.maxWeek || 14, weekTimes(t) + +d.d)) }); },
  splitmanual: (d, el) => { S.sheet.replaceManual = el.checked; refreshSheet(); },
  dosplit: () => { const rm = S.sheet.replaceManual; closeSheet(); saveSplit(S.week, true, rm); },
  markdone: (d) => {
    const a = S.cur.asg.find((x) => x.key === d.key), st = S.sheet;
    closeSheet();
    logTask({ taskId: a.taskId, name: a.name, who: st.who, date: st.day, points: a.points });
  },
  add: (d) => openSheet({ type: "pick", mode: "plan", who: d.who }),
  extra: () => openSheet({ type: "pick", mode: "done", who: S.me || "Robert" }),
  pickone: (d) => { const t = taskById(d.id); pickDo(t, t.name); },
  pickcustom: () => { const n = document.getElementById("search").value.trim(); if (n) pickDo(null, n); },
  logitem: (d) => openSheet({ type: "logitem", id: d.id }),
  dellog: (d) => { closeSheet(); deleteLog(d.id); },
  reassign: (d) => {
    const a = S.cur.asg.find((x) => x.key === d.key);
    closeSheet();
    moveAsg(a, d.who);
  },
  deltask: (d) => {
    const t = taskById(d.id);
    if (confirm(`Esborrar “${t.name}”?\nAnirà a la paperera de Notion (es pot recuperar des d'allà). L'historial es manté.`)) deleteTask(d.id);
  },
  comp: (d) => {
    const t = taskById(d.id);
    // S'afegeix a la seva setmana; després es marca com a feta com qualsevol altra
    addPlan({ taskId: t.id, name: t.name, who: d.who, week: S.cur.first, times: 1 });
  },

  // Registrar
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

  // Tasques
  newtask: () => {
    const name = document.getElementById("newname").value.trim();
    if (!name) return toast("Escriu el nom");
    const category = document.getElementById("newcat").value;
    const points = Number(document.getElementById("newpts").value) || 1;
    const id = tmpId();
    mutate(
      (dd) => dd.tasks.push({ id, name, category, points, fixedWho: null, fixedTimes: null }),
      () => api("POST", "task", { name, category, points }),
      `Tasca “${name}” creada`
    );
  },
};

// ───────────── arrossegar tasques d'una persona a l'altra ─────────────
// Ratolí: arrossegant la targeta. Mòbil: arrossegant la nansa ⠿ (així es pot fer scroll normal).
let drag = null, suppressClick = false;
document.addEventListener("pointerdown", (e) => {
  const card = e.target.closest(".asg");
  if (!card || S.tab !== "week" || e.button > 0 || e.target.closest("button")) return;
  const handle = e.target.closest(".handle");
  if (e.pointerType !== "mouse" && !handle) return;
  drag = { card, key: card.dataset.key, x: e.clientX, y: e.clientY, id: e.pointerId, started: false };
  if (handle) e.preventDefault();
});
document.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.started) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    const r = drag.card.getBoundingClientRect();
    Object.assign(drag, { started: true, dx: drag.x - r.left, dy: drag.y - r.top, ghost: drag.card.cloneNode(true) });
    drag.ghost.classList.add("ghost");
    drag.ghost.style.width = r.width + "px";
    document.body.appendChild(drag.ghost);
    drag.card.classList.add("dragging");
    document.body.classList.add("is-dragging");
  }
  e.preventDefault();
  drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px) rotate(1.5deg)`;
  const col = document.elementFromPoint(e.clientX, e.clientY)?.closest(".pcol[data-who]");
  document.querySelectorAll(".pcol.drop").forEach((c) => c !== col && c.classList.remove("drop"));
  col?.classList.add("drop");
  if (e.clientY < 70) window.scrollBy(0, -14); else if (e.clientY > innerHeight - 70) window.scrollBy(0, 14);
}, { passive: false });
function endDrag(e) {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.started) return;
  d.ghost.remove();
  d.card.classList.remove("dragging");
  document.body.classList.remove("is-dragging");
  document.querySelectorAll(".pcol.drop").forEach((c) => c.classList.remove("drop"));
  suppressClick = true; setTimeout(() => (suppressClick = false), 80);
  const col = e && document.elementFromPoint(e.clientX, e.clientY)?.closest(".pcol[data-who]");
  const a = S.cur?.asg.find((x) => x.key === d.key);
  if (col && a && col.dataset.who !== a.who) moveAsg(a, col.dataset.who);
}
document.addEventListener("pointerup", endDrag);
document.addEventListener("pointercancel", () => endDrag(null));

document.addEventListener("click", (e) => {
  if (suppressClick) return e.preventDefault();
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) fn(el.dataset, el, e);
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-chg]");
  if (el) {
    const v = el.value, id = el.dataset.id;
    if (el.dataset.chg === "name") { if (v.trim() && v.trim() !== taskById(id).name) patchTask(id, { name: v.trim() }); else el.value = taskById(id).name; }
    if (el.dataset.chg === "category") patchTask(id, { category: v });
    if (el.dataset.chg === "points") patchTask(id, { points: v === "" ? null : Number(v) });
    if (el.dataset.chg === "fixedWho") patchTask(id, v ? { fixedWho: v, fixedTimes: taskById(id).fixedTimes || 1 } : { fixedWho: null });
    if (el.dataset.chg === "fixedTimes") patchTask(id, { fixedTimes: Math.max(1, Math.min(taskById(id).maxWeek || 14, parseInt(v, 10) || 1)) });
    if (el.dataset.chg === "maxWeek") {
      const m = v === "" ? null : Math.max(1, Math.min(14, parseInt(v, 10) || 1));
      const ft = taskById(id).fixedTimes;
      patchTask(id, m && ft > m ? { maxWeek: m, fixedTimes: m } : { maxWeek: m });
    }
  }
  if (e.target.id === "logdate") { S.logDate = e.target.value; render(); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  if (e.key === "Enter" && e.target.id === "pin") ACT.pin();
  if (e.key === "Enter" && e.target.id === "search") {
    const vis = [...document.querySelectorAll("#picklist button")].find((b) => b.style.display !== "none");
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
