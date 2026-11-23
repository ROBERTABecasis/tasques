import { DS, notion, handler, httpError, w, isId, person } from "./_notion.js";

const CATEGORIES = ["Cuina", "Neteja", "Compres", "Roba", "Organització", "Altre"];
const FIXED = ["Robert", "Emma", "Rotació", "Els dos"];

// POST  /api/task {name, category?, points?}              → crea una tasca nova al catàleg
// PATCH /api/task {id, points?, fixedWho?, fixedTimes?, maxWeek?} → edita punts / tasca fixa / màxim setmanal
export default handler(async (req, body) => {
  if (req.method === "POST") {
    const name = String(body.name || "").trim();
    if (!name) throw httpError(400, "Falta el nom");
    const category = CATEGORIES.includes(body.category) ? body.category : "Altre";
    const page = await notion("POST", "/pages", {
      parent: { type: "data_source_id", data_source_id: DS.tasks },
      properties: { Tasca: w.title(name), Categoria: w.select(category), Punts: w.num(body.points ?? 1) },
    });
    return { id: page.id };
  }

  if (req.method === "PATCH") {
    const { id } = body;
    if (!isId(id)) throw httpError(400, "id no vàlid");
    const props = {};
    if ("points" in body) {
      const n = body.points === null || body.points === "" ? null : Number(body.points);
      if (n !== null && (!Number.isFinite(n) || n < 0 || n > 100)) throw httpError(400, "Punts no vàlids");
      props.Punts = w.num(n);
    }
    if ("fixedWho" in body) {
      if (body.fixedWho && !FIXED.includes(body.fixedWho)) person(body.fixedWho, false);
      props["Fixa de"] = w.select(body.fixedWho || null);
    }
    if ("fixedTimes" in body) {
      const t = body.fixedTimes === null || body.fixedTimes === "" ? null : Number(body.fixedTimes);
      if (t !== null && (!Number.isInteger(t) || t < 1 || t > 14)) throw httpError(400, "Cops no vàlids");
      props["Cops per setmana"] = w.num(t);
    }
    if ("maxWeek" in body) {
      const m = body.maxWeek === null || body.maxWeek === "" ? null : Number(body.maxWeek);
      if (m !== null && (!Number.isInteger(m) || m < 1 || m > 14)) throw httpError(400, "Màxim no vàlid");
      props["Màxim per setmana"] = w.num(m);
    }
    if (!Object.keys(props).length) throw httpError(400, "Res a canviar");

    const page = await notion("GET", `/pages/${id}`);
    if (page.parent?.data_source_id !== DS.tasks) throw httpError(400, "No és una tasca");
    await notion("PATCH", `/pages/${id}`, { properties: props });
    return { ok: true };
  }

  throw httpError(405, "Mètode no permès");
});
