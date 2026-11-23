import { DS, notion as raw, tokenFor, handler, httpError, w, isDate, isId, person } from "./_notion.js";

const notion = (method, path, body) => raw(method, path, body, tokenFor(DS.plan));

// POST   /api/plan {taskId, name, who, week, times?}            → assigna una tasca a algú per a una setmana (week = dilluns)
// POST   /api/plan {week, auto: true, items, replace?, removeIds?} → desa el repartiment automàtic de la setmana
// PATCH  /api/plan {id, who?, times?}                           → canvia de qui és o quantes vegades (0 = treta)
// DELETE /api/plan?id=…                                         → la treu de la planificació
export default handler(async (req, body) => {
  if (req.method === "POST" && body.auto) return saveAuto(body);

  if (req.method === "POST") {
    const page = await createEntry(body, false);
    return { id: page.id };
  }

  if (req.method === "PATCH") {
    const { id } = body;
    if (!isId(id)) throw httpError(400, "id no vàlid");
    const props = {};
    if ("who" in body) props.Qui = w.select(person(body.who));
    if ("times" in body) props.Cops = w.num(validTimes(body.times));
    if (!Object.keys(props).length) throw httpError(400, "Res a canviar");
    await checkPlanPage(id);
    await notion("PATCH", `/pages/${id}`, { properties: props });
    return { ok: true };
  }

  if (req.method === "DELETE") {
    const id = req.query.id;
    if (!isId(id)) throw httpError(400, "id no vàlid");
    await checkPlanPage(id);
    await notion("PATCH", `/pages/${id}`, { in_trash: true });
    return { ok: true };
  }

  throw httpError(405, "Mètode no permès");
});

async function checkPlanPage(id) {
  const page = await notion("GET", `/pages/${id}`);
  if (page.parent?.data_source_id !== DS.plan) throw httpError(400, "No és de la planificació");
}

function validTimes(v) {
  const t = v == null ? 1 : Number(v);
  if (!Number.isInteger(t) || t < 0 || t > 14) throw httpError(400, "Vegades no vàlides");
  return t;
}

async function createEntry({ taskId, name, who, week, times }, auto) {
  times = validTimes(times);
  if (!name || !isDate(week)) throw httpError(400, "Falten dades");
  if (taskId && !isId(taskId)) throw httpError(400, "Tasca no vàlida");
  person(who);

  const props = { Nom: w.title(name), Qui: w.select(who), Setmana: w.date(week), Cops: w.num(times), Auto: w.checkbox(auto) };
  const create = (p) => notion("POST", "/pages", { parent: { type: "data_source_id", data_source_id: DS.plan }, properties: p });
  try {
    return await create({ ...props, Tasca: w.relation(taskId) });
  } catch (e) {
    // Si la integració de planificació no veu la base de tasques, es desa només amb el nom
    // (l'app ja relaciona les tasques pel nom).
    if (!taskId || !/could not find page/i.test(e.message)) throw e;
    return create(props);
  }
}

// Repartiment automàtic: només es crea si la setmana encara no en té (o si replace = true, el substitueix)
async function saveAuto({ week, items, replace, removeIds = [] }) {
  if (!isDate(week) || !Array.isArray(items) || items.length > 40) throw httpError(400, "Dades no vàlides");
  if (!Array.isArray(removeIds) || removeIds.length > 60 || !removeIds.every(isId)) throw httpError(400, "removeIds no vàlids");
  const existing = await notion("POST", `/data_sources/${DS.plan}/query`, {
    page_size: 100,
    filter: { and: [{ property: "Setmana", date: { equals: week } }, { property: "Auto", checkbox: { equals: true } }] },
  });
  if (existing.results.length && !replace) return { skipped: true };
  await inBatches(existing.results, (pg) => notion("PATCH", `/pages/${pg.id}`, { in_trash: true }));
  // les posades a mà que es tornen a repartir (només si són d'aquesta base i d'aquesta setmana)
  await inBatches(removeIds, async (id) => {
    const pg = await notion("GET", `/pages/${id}`);
    if (pg.parent?.data_source_id === DS.plan && pg.properties?.Setmana?.date?.start?.slice(0, 10) === week) await notion("PATCH", `/pages/${id}`, { in_trash: true });
  });
  const pages = await inBatches(items, (it) => createEntry({ ...it, week }, true));
  return { ids: pages.map((p) => p.id) };
}

// Notion permet ~3 peticions/segon: les fem de 3 en 3
async function inBatches(list, fn) {
  const out = [];
  for (let i = 0; i < list.length; i += 3) out.push(...(await Promise.all(list.slice(i, i + 3).map(fn))));
  return out;
}
