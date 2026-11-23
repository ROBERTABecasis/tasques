import { DS, notion as raw, tokenFor, handler, httpError, w, isDate, isId, person } from "./_notion.js";

const notion = (method, path, body) => raw(method, path, body, tokenFor(DS.plan));

// POST   /api/plan {taskId, name, who, week, times?} → assigna una tasca a algú per a una setmana (week = dilluns)
// DELETE /api/plan?id=…                               → la treu de la planificació
export default handler(async (req, body) => {
  if (req.method === "POST") {
    const { taskId, name, who, week } = body;
    const times = body.times == null ? 1 : Number(body.times);
    if (!name || !isDate(week)) throw httpError(400, "Falten dades");
    if (!Number.isInteger(times) || times < 1 || times > 14) throw httpError(400, "Cops no vàlids");
    if (taskId && !isId(taskId)) throw httpError(400, "Tasca no vàlida");
    person(who);

    const props = {
      Nom: w.title(name),
      Qui: w.select(who),
      Setmana: w.date(week),
      Cops: w.num(times),
    };
    const create = (p) => notion("POST", "/pages", { parent: { type: "data_source_id", data_source_id: DS.plan }, properties: p });
    let page;
    try {
      page = await create({ ...props, Tasca: w.relation(taskId) });
    } catch (e) {
      // Si la integració de planificació no veu la base de tasques, es desa només amb el nom
      // (l'app ja relaciona les tasques pel nom).
      if (!taskId || !/could not find page/i.test(e.message)) throw e;
      page = await create(props);
    }
    return { id: page.id };
  }

  if (req.method === "DELETE") {
    const id = req.query.id;
    if (!isId(id)) throw httpError(400, "id no vàlid");
    const page = await notion("GET", `/pages/${id}`);
    if (page.parent?.data_source_id !== DS.plan) throw httpError(400, "No és de la planificació");
    await notion("PATCH", `/pages/${id}`, { in_trash: true });
    return { ok: true };
  }

  throw httpError(405, "Mètode no permès");
});
