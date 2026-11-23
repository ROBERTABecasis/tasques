# 🏠 Tasques de la llar

Planificador setmanal de tasques de casa (Robert i Emma) amb punts. Les dades viuen a Notion; l'app és a Vercel.

## Què fa

- **🗓️ Setmana**: tauler dl–dg + "qualsevol dia". Hi surten soles les tasques **fixes** i les que planifiqueu a mà (＋ Afegir). Toca una targeta per marcar-la feta (per tu, l'altre o tots dos), desfer-la, passar-la a l'altre o treure-la.
- **Punts**: cada tasca val uns punts. Si a algú li tocava una tasca i la fa l'altre, queda "fet per Emma" i a qui li tocava li surt que **deu aquests punts**, amb suggeriments de tasques per compensar. Les tasques extres (no planificades) també sumen a favor.
- **➕ Extra** (a dalt de la setmana): apuntar una cosa feta que no estava planificada (també una que no és al catàleg).
- **📊 Marcador**: punts per mes, últimes setmanes, per tasca i la llista de registres (es poden esborrar).
- **⚙️ Tasques**: editar/esborrar tasques, punts, de qui són (Robert / Emma / Tots dos / 🎲 Repartir / 🔄 Rotació), cops per setmana i màxim per setmana. Les de **Repartir** l'app les reparteix sola cada setmana en dos paquets amb els mateixos punts (es poden canviar a mà o tornar a repartir).

## Notion

| Base | Ús |
|---|---|
| 🏠 Tasques de la llar | Catàleg: `Punts`, `Fixa de`, `Dies fixos` (+ les columnes d'abans) |
| 📋 Historial de tasques | Cada tasca feta: `Data`, `Qui`, `Tasca`, `Punts`, `Nota` |
| 🗓️ Planificació setmanal | Tasques planificades puntualment: `Tasca`, `Qui`, `Dia`, `Qualsevol dia` |

La integració de Notion ha de tenir accés a les tres bases (a cada base: `···` → Connexions → la integració).

## Vercel

Variables d'entorn (Settings → Environment Variables, o `vercel env add`):

- `NOTION_TOKEN` — token de la integració "tasques" (Tasques de la llar + Historial)
- `NOTION_TOKEN_PLAN` — token de la integració "planning" (Planificació setmanal). Opcional: si no hi és, s'usa `NOTION_TOKEN`
- `APP_PIN` — opcional: si hi és, l'app demana aquest PIN el primer cop a cada dispositiu (ara mateix no està posat)

Desplegar: `vercel --prod`

## Provar en local sense Notion

```bash
npm run mock   # http://localhost:5178 amb dades d'exemple en memòria
```

## GitHub Action

`sync_and_render.py` continua corrent cada dia: si algú marca "Darrera vegada fet" directament a Notion, ho afegeix a l'Historial.
