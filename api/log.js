import { DS, notion, handler, httpError, w, isDate, isId, person, date, select, num } from "./_notion.js";

// Dilluns i diumenge de la setmana d'una data (YYYY-MM-DD)
function weekRange(d) {
  const t = new Date(d + "T00:00:00Z");
  const mon = new Date(t);
  mon.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  const sun = new Date(mon);
  sun.setUTCDate(mon.getUTCDate() + 6);
  return [mon.toISOString().slice(0, 10), sun.toISOString().slice(0, 10)];
}

// POST   /api/log  {taskId?, name, who, date, points?, note?}  → registra una tasca feta
// PATCH  /api/log  {id, who?, date?}                          → corregeix qui / quin dia
// DELETE /api/log?id=…                                         → l'esborra (paperera de Notion)
export default handler(async (req, body) => {
  if (req.method === "POST") {
    const { taskId, name, who, note } = body;
    const d = body.date;
    if (!name || !isDate(d)) throw httpError(400, "Falten dades");
    if (taskId && !isId(taskId)) throw httpError(400, "Tasca no vàlida");
    person(who);

    // "Màxim per setmana": no es pot registrar més cops dels permesos la mateixa setmana
    const task = taskId ? await notion("GET", `/pages/${taskId}`) : null;
    const max = task ? num(task, "Màxim per setmana") : null;
    if (max) {
      const [mon, sun] = weekRange(d);
      const r = await notion("POST", `/data_sources/${DS.log}/query`, {
        page_size: Math.min(100, max),
        filter: { and: [
          { property: "Tasca", relation: { contains: taskId } },
          { property: "Data", date: { on_or_after: mon } },
          { property: "Data", date: { on_or_before: sun } },
        ] },
      });
      if (r.results.length >= max) {
        const prev = r.results[0];
        throw httpError(409, max === 1
          ? `Ja està feta aquesta setmana (${date(prev, "Data")}, ${select(prev, "Qui")})`
          : `Ja s'ha fet ${max} cops aquesta setmana (el màxim)`);
      }
    }

    const page = await notion("POST", "/pages", {
      parent: { type: "data_source_id", data_source_id: DS.log },
      properties: {
        "Tasca feta": w.title(name),
        Data: w.date(d),
        Qui: w.select(who),
        Tasca: w.relation(taskId),
        Punts: w.num(body.points),
        Nota: w.text(note),
      },
    });

    // Manté al dia "Darrera vegada fet" de la tasca (com feia el sistema antic)
    if (task) {
      const last = date(task, "Darrera vegada fet");
      if (!last || d >= last) {
        await notion("PATCH", `/pages/${taskId}`, {
          properties: { "Darrera vegada fet": w.date(d), "Qui ho ha fet per ultim cop": w.select(who) },
        });
      }
    }
    return { id: page.id };
  }

  // PATCH /api/log {id, who?, date?} → corregeix qui l'ha fet o el dia
  if (req.method === "PATCH") {
    const { id, who } = body;
    if (!isId(id)) throw httpError(400, "id no vàlid");
    if (body.date !== undefined && !isDate(body.date)) throw httpError(400, "Data no vàlida");
    const page = await notion("GET", `/pages/${id}`);
    if (page.parent?.data_source_id !== DS.log) throw httpError(400, "No és del historial");
    const props = {};
    if (who !== undefined) props.Qui = w.select(person(who));
    if (body.date !== undefined) props.Data = w.date(body.date);
    if (!Object.keys(props).length) throw httpError(400, "Res a canviar");
    await notion("PATCH", `/pages/${id}`, { properties: props });
    return { ok: true };
  }

  if (req.method === "DELETE") {
    const id = req.query.id;
    if (!isId(id)) throw httpError(400, "id no vàlid");
    const page = await notion("GET", `/pages/${id}`);
    if (page.parent?.data_source_id !== DS.log) throw httpError(400, "No és del historial");
    await notion("PATCH", `/pages/${id}`, { in_trash: true });
    return { ok: true };
  }

  throw httpError(405, "Mètode no permès");
});
