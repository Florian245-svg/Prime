// Module Habitudes : liste du jour, régularité, historique.
import * as db from "../db.js";
import { icon } from "../icons.js";
import { esc, dayKey, addDays, startOfWeek, WEEKDAYS_SHORT, parseDay, pct, plural, shortDate } from "../util.js";
import { loadAll, CATEGORIES, catColor, isDue, isDone, toggleHabit, deleteHabit, rangeStats, dayStats, streak, bestStreak, totalDone, frequencyLabel } from "../data.js";
import { ring, bars } from "../charts.js";
import { formSheet, toast } from "../ui.js";
import { head, addBtn, empty, back, notFound, onActions, catDot } from "./common.js";

const habitFields = [
  { name: "name", label: "Nom de l'habitude", required: true, placeholder: "Ex. : 20 min de lecture" },
  { name: "category", label: "Catégorie", type: "select", required: true, options: CATEGORIES.map(c => ({ value: c, label: c })), default: "Discipline" },
  { name: "days", label: "Fréquence", type: "days", required: true, help: "Tous les jours sélectionnés par défaut. Décoche les jours où elle n'est pas prévue." }
];

export async function addHabit() {
  const v = await formSheet({ title: "Nouvelle habitude", fields: habitFields, submitLabel: "Ajouter" });
  if (!v || v === "delete") return;
  await db.put("habits", v);
  toast("Habitude ajoutée.", "success");
}

async function editHabit(h) {
  const v = await formSheet({ title: "Modifier l'habitude", fields: habitFields, values: h, deletable: true });
  if (!v) return;
  if (v === "delete") { await deleteHabit(h.id); toast("Habitude supprimée."); location.hash = "#/habitudes"; return; }
  await db.put("habits", { ...h, ...v });
  toast("Habitude modifiée.", "success");
}

// Bouton de validation (réutilisé sur l'accueil).
export const checkBtn = (h, done) => `
  <button type="button" class="check${done ? " on" : ""}" data-act="toggle" data-id="${esc(h.id)}" aria-pressed="${done}" aria-label="${done ? "Annuler la validation de" : "Valider"} ${esc(h.name)}">
    ${icon("tick")}
  </button>`;

export const habitRow = (h, done, meta = "") => `
  <div class="habit${done ? " done" : ""}">
    ${checkBtn(h, done)}
    <a class="habit-main" href="#/habitude/${encodeURIComponent(h.id)}">
      <b>${esc(h.name)}</b>
      <small>${catDot(catColor(h.category))}${esc(h.category)}${meta ? ` · ${meta}` : ""}</small>
    </a>
  </div>`;

export const toggleHandler = async (el) => {
  el.disabled = true;
  const done = await toggleHabit(el.dataset.id);
  if (done && navigator.vibrate) navigator.vibrate(12);
};

function last7(h, logSet) {
  const today = new Date();
  let html = "";
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const cls = !isDue(h, d) ? "off" : isDone(logSet, h.id, d) ? "on" : i === 0 ? "today" : "miss";
    html += `<i class="${cls}" title="${shortDate(d)}"></i>`;
  }
  return `<span class="dots" aria-hidden="true">${html}</span>`;
}

export const habitsView = {
  title: "Habitudes",
  async render() {
    const all = await loadAll();
    const { habits, logSet, habitLogs } = all;
    const add = addBtn("add", "Ajouter une habitude");
    if (!habits.length) return `${head("Discipline", "Habitudes", "Ce que tu fais chaque jour te construit.", add)}
      ${empty("check", "Aucune habitude", "Ajoute ta première habitude : tu pourras la valider chaque jour et suivre ta régularité.",
        `<button type="button" class="btn primary" data-act="add">${icon("plus")}Ajouter une habitude</button>`)}`;

    const today = new Date();
    const st = dayStats(habits, logSet, today);
    const due = habits.filter(h => isDue(h, today));
    const notDue = habits.filter(h => !isDue(h, today));
    due.sort((a, b) => isDone(logSet, a.id, today) - isDone(logSet, b.id, today));

    const ws = startOfWeek(today);
    const weekBars = WEEKDAYS_SHORT.map((l, i) => {
      const d = addDays(ws, i);
      const future = dayKey(d) > dayKey(today);
      const s = future ? { rate: 0, due: 0 } : dayStats(habits, logSet, d);
      return { label: l, value: s.rate, display: s.due ? s.rate + "%" : "", highlight: dayKey(d) === dayKey(today) };
    });
    const week = rangeStats(habits, logSet, ws, today);

    return `${head("Discipline", "Habitudes", "Ce que tu fais chaque jour te construit.", add)}
      <div class="card hero">
        ${ring(st.rate, { sub: "aujourd'hui" })}
        <div>
          <h2>${st.due ? `${st.done} / ${st.due} accomplies` : "Rien de prévu aujourd'hui"}</h2>
          <p>${st.due === 0 ? "Profite de ta journée." : st.done === st.due ? "Journée parfaite. Bravo !" : `Encore ${plural(st.due - st.done, "habitude")} à valider.`}</p>
        </div>
      </div>

      ${due.length ? `<p class="section-title">Aujourd'hui</p>
      <div class="list">${due.map(h => habitRow(h, isDone(logSet, h.id, today), `🔥 ${streak(h, logSet, today)}`)).join("")}</div>` : ""}

      <p class="section-title">Régularité de la semaine</p>
      <div class="card">
        ${bars(weekBars, { max: 100, height: 96 })}
        <p class="center muted">${week.due ? `${week.rate} % des habitudes prévues accomplies (${week.done}/${week.due})` : "Pas encore de données cette semaine."}</p>
      </div>

      <p class="section-title">Toutes mes habitudes</p>
      <div class="list">
        ${habits.map(h => `<a class="row link" href="#/habitude/${encodeURIComponent(h.id)}">
          <span class="ico" style="color:${catColor(h.category)}">${icon("check")}</span>
          <div><b>${esc(h.name)}</b><small>${esc(frequencyLabel(h))} · ${plural(totalDone(h, habitLogs), "jour validé", "jours validés")}</small>${last7(h, logSet)}</div>
          <span class="chev">${icon("chevronRight")}</span></a>`).join("")}
      </div>
      ${notDue.length ? `<p class="hint">Pas prévues aujourd'hui : ${notDue.map(h => esc(h.name)).join(", ")}.</p>` : ""}`;
  },
  mount(root) {
    onActions(root, { add: addHabit, toggle: toggleHandler });
  }
};

// Détail d'une habitude : statistiques et historique (16 semaines).
export const habitDetailView = {
  title: "Habitude",
  tab: "habitudes",
  async render([id]) {
    const all = await loadAll();
    const h = all.habits.find(x => x.id === id);
    if (!h) return notFound("#/habitudes", "Habitudes");
    const today = new Date();
    const r30 = rangeStats([h], all.logSet, addDays(today, -29), today);
    const weeks = 16;
    const start = addDays(startOfWeek(today), -7 * (weeks - 1));
    let grid = "";
    for (let w = 0; w < weeks; w++) {
      grid += '<div class="hm-col">';
      for (let d = 0; d < 7; d++) {
        const day = addDays(start, w * 7 + d);
        const k = dayKey(day);
        if (k > dayKey(today)) { grid += '<span class="hm future"></span>'; continue; }
        const due = isDue(h, day), done = isDone(all.logSet, h.id, day);
        grid += due
          ? `<button type="button" class="hm ${done ? "on" : "miss"}" data-act="toggleDay" data-day="${k}" aria-label="${shortDate(day)} : ${done ? "validé" : "non validé"}"></button>`
          : `<span class="hm off" title="${shortDate(day)}"></span>`;
      }
      grid += "</div>";
    }
    return `${back("#/habitudes", "Habitudes")}
      ${head(h.category, h.name, frequencyLabel(h), `<button type="button" class="btn-add ghost" data-act="edit" aria-label="Modifier">${icon("edit")}</button>`)}
      <div class="grid-2 stats">
        <div class="card soft stat"><b>🔥 ${streak(h, all.logSet, today)}</b><small>Série actuelle</small></div>
        <div class="card soft stat"><b>${bestStreak(h, all.habitLogs)}</b><small>Meilleure série</small></div>
        <div class="card soft stat"><b>${totalDone(h, all.habitLogs)}</b><small>Jours validés</small></div>
        <div class="card soft stat"><b>${r30.due ? r30.rate + "%" : "—"}</b><small>Réussite sur 30 jours</small></div>
      </div>
      <p class="section-title">Historique</p>
      <div class="card">
        <div class="heatmap"><div class="hm-days">${WEEKDAYS_SHORT.map(d => `<span>${d}</span>`).join("")}</div>${grid}</div>
        <p class="legend"><span><i class="hm on"></i>Validé</span><span><i class="hm miss"></i>Manqué</span><span><i class="hm off"></i>Non prévu</span></p>
        <p class="hint">Touche un jour passé pour corriger un oubli.</p>
      </div>`;
  },
  mount(root, rerender, [id]) {
    onActions(root, {
      edit: async () => { const h = await db.get("habits", id); if (h) await editHabit(h); },
      toggleDay: async (el) => { await toggleHabit(id, parseDay(el.dataset.day)); }
    });
  }
};
