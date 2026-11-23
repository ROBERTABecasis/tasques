import { DS, notion as raw, tokenFor, handler, httpError, w, isDate, isId, person } from "./_notion.js";

const notion = (method, path, body) => raw(method, path, body, tokenFor(DS.plan));

// POST   /api/plan {taskId, name, who, date, anyDay?} → planifica una tasca per a un dia (o per a la setmana)
// DELETE /api/plan?id=…                               → la treu de la planificació
export default handler(async (req, body) => {
  if (req.method === "POST") {
    const { taskId, name, who, anyDay } = body;
    if (!name || !isDate(body.date)) throw httpError(400, "Falten dades");
    if (taskId && !isId(taskId)) throw httpError(400, "Tasca no vàlida");
    person(who);

    const props = {
      Nom: w.title(name),
      Qui: w.select(who),
      Dia: w.date(body.date),
      "Qualsevol dia": w.checkbox(anyDay),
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
