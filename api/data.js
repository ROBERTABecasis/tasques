import { DS, queryAll, handler, httpError, title, text, select, date, num, relation, checkbox } from "./_notion.js";

// GET /api/data → catàleg de tasques, planificació i historial
export default handler(async (req) => {
  if (req.method !== "GET") throw httpError(405, "Mètode no permès");

  const warnings = [];
  const [tasks, log, plan] = await Promise.all([
    queryAll(DS.tasks),
    queryAll(DS.log),
    // Si la integració encara no té accés a la base de planificació, l'app funciona igualment
    queryAll(DS.plan).catch((e) => { warnings.push("plan:" + e.message); return []; }),
  ]);

  return {
    warnings,
    tasks: tasks.map((pg) => ({
      id: pg.id,
      name: title(pg, "Tasca"),
      category: select(pg, "Categoria"),
      freq: select(pg, "Freqüència"),
      points: num(pg, "Punts"),
      fixedWho: select(pg, "Fixa de"),
      fixedTimes: num(pg, "Cops per setmana"),
      maxWeek: num(pg, "Màxim per setmana"),
      lastDone: date(pg, "Darrera vegada fet"),
      lastWho: select(pg, "Qui ho ha fet per ultim cop"),
    })),
    log: log
      .map((pg) => ({
        id: pg.id,
        taskId: relation(pg, "Tasca")[0] || null,
        name: title(pg, "Tasca feta"),
        who: select(pg, "Qui"),
        date: date(pg, "Data"),
        points: num(pg, "Punts"),
        note: text(pg, "Nota"),
      }))
      .filter((e) => e.date && e.who),
    plan: plan
      .map((pg) => ({
        id: pg.id,
        taskId: relation(pg, "Tasca")[0] || null,
        name: title(pg, "Nom"),
        who: select(pg, "Qui"),
        week: date(pg, "Setmana"),
        times: num(pg, "Cops"),
        auto: checkbox(pg, "Auto"),
      }))
      .filter((e) => e.week && e.who),
    updated: new Date().toISOString(),
  };
});
