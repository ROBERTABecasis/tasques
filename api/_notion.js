// Helpers compartits per a les funcions de /api (els fitxers amb "_" no són endpoints a Vercel)

export const DS = {
  tasks: "0f191b14-c6b0-4baa-976d-d4ef7065ddec", // 🏠 Tasques de la llar
  log: "41bb1478-0e6f-4976-831d-4eddf599af01", // 📋 Historial de tasques
  plan: "421120df-a33b-8168-8463-000b01a9d595", // 🗓️ Planificació setmanal
};

const BASE = "https://api.notion.com/v1";
const PEOPLE = ["Robert", "Emma", "Els dos"];
const DAYS = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];

// La base de planificació pot anar amb una integració pròpia (NOTION_TOKEN_PLAN); si no, s'usa NOTION_TOKEN
export const tokenFor = (dsId) => (dsId === DS.plan && process.env.NOTION_TOKEN_PLAN) || process.env.NOTION_TOKEN;

export async function notion(method, path, body, token = process.env.NOTION_TOKEN) {
  if (!token) throw httpError(500, "Falta NOTION_TOKEN a Vercel");
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": "2025-09-03",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw httpError(res.status, json.message || `Notion ${res.status}`);
  return json;
}

export async function queryAll(dsId, extra = {}) {
  const out = [];
  let cursor;
  do {
    const r = await notion("POST", `/data_sources/${dsId}/query`, {
      page_size: 100,
      ...extra,
      ...(cursor ? { start_cursor: cursor } : {}),
    }, tokenFor(dsId));
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  return out;
}

// ---- lectura de propietats ----
const p = (page, name) => page.properties?.[name];
export const title = (pg, n) => (p(pg, n)?.title || []).map((t) => t.plain_text).join("");
export const text = (pg, n) => (p(pg, n)?.rich_text || []).map((t) => t.plain_text).join("");
export const select = (pg, n) => p(pg, n)?.select?.name || null;
export const multi = (pg, n) => (p(pg, n)?.multi_select || []).map((o) => o.name);
export const date = (pg, n) => p(pg, n)?.date?.start?.slice(0, 10) || null;
export const num = (pg, n) => (typeof p(pg, n)?.number === "number" ? p(pg, n).number : null);
export const relation = (pg, n) => (p(pg, n)?.relation || []).map((r) => r.id);
export const checkbox = (pg, n) => !!p(pg, n)?.checkbox;

// ---- escriptura ----
export const w = {
  title: (s) => ({ title: [{ type: "text", text: { content: String(s).slice(0, 200) } }] }),
  text: (s) => ({ rich_text: s ? [{ type: "text", text: { content: String(s).slice(0, 2000) } }] : [] }),
  select: (s) => ({ select: s ? { name: s } : null }),
  multi: (arr) => ({ multi_select: arr.map((name) => ({ name })) }),
  date: (d) => ({ date: d ? { start: d } : null }),
  num: (n) => ({ number: n === null || n === undefined || n === "" ? null : Number(n) }),
  relation: (id) => ({ relation: id ? [{ id }] : [] }),
  checkbox: (b) => ({ checkbox: !!b }),
};

// ---- validació ----
export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
export const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const isId = (s) => typeof s === "string" && /^[0-9a-f-]{32,36}$/i.test(s);
export function person(s, allowBoth = true) {
  if (!PEOPLE.includes(s) || (!allowBoth && s === "Els dos")) throw httpError(400, "Persona no vàlida");
  return s;
}
export function days(arr) {
  if (!Array.isArray(arr) || arr.some((d) => !DAYS.includes(d))) throw httpError(400, "Dies no vàlids");
  return arr;
}

// ---- wrapper de handler: PIN + errors ----
export function handler(fn) {
  return async (req, res) => {
    try {
      const pin = process.env.APP_PIN;
      if (pin && req.headers["x-pin"] !== pin) throw httpError(401, "PIN incorrecte");
      let body = req.body;
      if (typeof body === "string" && body) body = JSON.parse(body);
      const out = await fn(req, body || {});
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json(out ?? { ok: true });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message || "Error" });
    }
  };
}
