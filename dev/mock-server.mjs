// Servidor local per provar la interfície sense Notion: `node dev/mock-server.mjs` → http://localhost:5178
// Les dades viuen en memòria (es perden en reiniciar).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 5178;
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (k) => { const d = new Date(); d.setDate(d.getDate() - k); return iso(d); };

const T = (name, category, points, fixedWho = null, fixedTimes = null) => ({ id: id(), name, category, points, fixedWho, fixedTimes, maxWeek: { "Netejar el bany": 1, "Fregar el terra": 1, "Fer la compra": 2, "Fer el llit": 7, "treure caques": 7 }[name] ?? null, lastDone: null, lastWho: null, freq: null });
const tasks = [
  T("Cuinar", "Cuina", 2, "Repartir", 7), T("Fregar els plats", "Cuina", 2, "Repartir", 7),
  T("Netejar la cuina", "Cuina", 3, "Repartir", 3), T("Netejar el bany", "Neteja", 4, "Repartir", 1), T("Fregar el terra", "Neteja", 3, "Repartir", 1),
  T("Escombrar / passar l'aspirador", "Neteja", 3, "Repartir", 1), T("Treure les escombraries", "Neteja", 1, "Repartir", 3), T("treure caques", "Neteja", 1, "Emma", 7),
  T("Posar la rentadora", "Roba", 1, "Repartir", 1), T("Estendre la roba", "Roba", 1), T("Plegar i guardar la roba", "Roba", 2), T("Fer la compra", "Compres", 3, "Repartir", 2),
  T("Organitzar la nevera", "Organització", 2), T("Ordenar", "Organització", 2), T("Fer el llit", "Organització", 1, "Robert", 7), T("Treure la pols", "Neteja", 2), T("Netejar vidres i miralls", "Neteja", 3),
];
const byName = (s) => tasks.find((t) => t.name === s);
const log = [];
const L = (name, who, k) => log.push({ id: id(), taskId: byName(name)?.id || null, name, who, date: daysAgo(k), points: null, note: "" });
for (let k = 1; k < 40; k++) { L("Fregar els plats", k % 3 ? "Emma" : "Robert", k); if (k % 4 === 0) L("Cuinar", k % 8 ? "Emma" : "Robert", k); if (k % 6 === 0) L("Escombrar / passar l'aspirador", "Robert", k); }
L("Fregar el terra", "Emma", 0); // l'Emma ha fregat (li tocava al Robert)
const plan = [];

const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((r) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => r(s ? JSON.parse(s) : {})); });

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  if (p.startsWith("/api/")) {
    await new Promise((r) => setTimeout(r, 250)); // latència simulada
    const b = req.method === "GET" || req.method === "DELETE" ? {} : await body(req);
    const qid = url.searchParams.get("id");
    if (p === "/api/data") return json(res, 200, { tasks, log, plan, updated: new Date().toISOString() });
    if (p === "/api/log" && req.method === "POST") {
      const tt = tasks.find((x) => x.id === b.taskId);
      if (tt?.maxWeek) {
        const d = new Date(b.date + "T00:00:00Z"); const mon = new Date(d); mon.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
        const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6); const [a, z] = [mon, sun].map((x) => x.toISOString().slice(0, 10));
        if (log.filter((x) => x.taskId === tt.id && x.date >= a && x.date <= z).length >= tt.maxWeek) return json(res, 409, { error: "Màxim setmanal" });
      }
      const e = { id: id(), ...b }; log.unshift(e);
      const t = tasks.find((x) => x.id === b.taskId); if (t && (!t.lastDone || b.date >= t.lastDone)) { t.lastDone = b.date; t.lastWho = b.who; }
      return json(res, 200, { id: e.id });
    }
    if (p === "/api/log" && req.method === "PATCH") { const e = log.find((x) => x.id === b.id); if (e) Object.assign(e, b.who ? { who: b.who } : {}, b.date ? { date: b.date } : {}); return json(res, 200, { ok: true }); }
    if (p === "/api/log" && req.method === "DELETE") { const i = log.findIndex((x) => x.id === qid); if (i >= 0) log.splice(i, 1); return json(res, 200, { ok: true }); }
    if (p === "/api/plan" && req.method === "POST" && b.auto) {
      const has = plan.some((x) => x.week === b.week && x.auto);
      if (has && !b.replace) return json(res, 200, { skipped: true });
      for (let i = plan.length - 1; i >= 0; i--) if ((plan[i].week === b.week && plan[i].auto) || (b.removeIds || []).includes(plan[i].id)) plan.splice(i, 1);
      const ids = b.items.map((it) => { const e = { id: id(), ...it, week: b.week, auto: true }; plan.push(e); return e.id; });
      return json(res, 200, { ids });
    }
    if (p === "/api/plan" && req.method === "PATCH") { const e = plan.find((x) => x.id === b.id); if (e) { if (b.who) e.who = b.who; if (b.times != null) e.times = b.times; } return json(res, 200, { ok: true }); }
    if (p === "/api/task" && req.method === "DELETE") { const i = tasks.findIndex((x) => x.id === qid); if (i >= 0) tasks.splice(i, 1); return json(res, 200, { ok: true }); }
    if (p === "/api/plan" && req.method === "POST") { const e = { id: id(), ...b, times: b.times ?? 1 }; plan.push(e); return json(res, 200, { id: e.id }); }
    if (p === "/api/plan" && req.method === "DELETE") { const i = plan.findIndex((x) => x.id === qid); if (i >= 0) plan.splice(i, 1); return json(res, 200, { ok: true }); }
    if (p === "/api/task" && req.method === "PATCH") { Object.assign(tasks.find((t) => t.id === b.id), b); return json(res, 200, { ok: true }); }
    if (p === "/api/task" && req.method === "POST") { const t = T(b.name, b.category, b.points); tasks.push(t); return json(res, 200, { id: t.id }); }
    return json(res, 404, { error: "no" });
  }
  const file = path.join(ROOT, p === "/" ? "index.html" : p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "text/plain";
  res.writeHead(200, { "Content-Type": type + "; charset=utf-8" });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Mock a http://localhost:${PORT}`));
