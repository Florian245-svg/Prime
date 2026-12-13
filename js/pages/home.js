// Accueil : tableau de bord du jour.
import { icon } from "../icons.js";
import { esc, todayLabel, greeting, startOfWeek, formatMinutes, plural, shortDate, dayKey } from "../util.js";
import { getSetting } from "../db.js";
import { loadAll, isDue, isDone, dayStats, streak, rangeStats, sortGoals, goalProgress, nextTasks, focusMinutes } from "../data.js";
import { ring, hbar } from "../charts.js";
import { onActions } from "./common.js";
import { habitRow, toggleHandler, addHabit } from "./habits.js";
import { focusBanner } from "./focus.js";

export const homeView = {
  title: "Accueil",
  async render() {
    const [all, name, active] = await Promise.all([loadAll(), getSetting("name", ""), getSetting("focusActive")]);
    const today = new Date();
    const st = dayStats(all.habits, all.logSet, today);
    const due = all.habits.filter(h => isDue(h, today));
    due.sort((a, b) => isDone(all.logSet, a.id, today) - isDone(all.logSet, b.id, today));
    const priority = sortGoals(all.goals.filter(g => g.status === "en-cours")).slice(0, 3);
    const tasks = nextTasks(all.goals, 4);
    const ws = startOfWeek(today);
    const week = rangeStats(all.habits, all.logSet, ws, today);
    const focusWeek = focusMinutes(all.focusSessions, ws);
    const stepsWeek = all.goals.reduce((t, g) => t + (g.steps || []).filter(s => s.done && s.doneAt && s.doneAt >= ws.toISOString()).length, 0);

    let msg;
    if (!all.habits.length) msg = "Commence par ajouter tes habitudes.";
    else if (!st.due) msg = "Aucune habitude prévue aujourd'hui.";
    else if (st.done === st.due) msg = "Toutes tes habitudes sont validées. Journée parfaite !";
    else if (st.done === 0) msg = "Ta journée commence : une habitude à la fois.";
    else msg = `Encore ${plural(st.due - st.done, "habitude")} pour une journée parfaite.`;

    return `
      <div class="brand">
        <img src="icon-192.png" alt="" width="34" height="34">
        <div><b>PRIME</b><small>BECOME YOUR BEST SELF.</small></div>
      </div>
      <header class="page-head">
        <div>
          <p class="eyebrow">${esc(todayLabel(today))}</p>
          <h1>${esc(greeting(today))}${name ? ` ${esc(name)}` : ""}</h1>
          <p>${esc(msg)}</p>
        </div>
      </header>

      ${active ? focusBanner(active) : ""}

      <div class="card hero">
        ${ring(st.rate, { sub: "du jour" })}
        <div>
          <h2>Progression du jour</h2>
          <p>${st.due ? `${st.done} / ${st.due} habitudes accomplies` : all.habits.length ? "Rien de prévu aujourd'hui." : "Ajoute une habitude pour lancer ton suivi."}</p>
        </div>
      </div>

      <p class="section-title">Habitudes du jour</p>
      ${due.length
        ? `<div class="list">${due.map(h => habitRow(h, isDone(all.logSet, h.id, today), `🔥 ${streak(h, all.logSet, today)}`)).join("")}</div>`
        : `<div class="card soft"><p>${all.habits.length ? "Aucune habitude prévue aujourd'hui." : "Tu n'as pas encore d'habitude."}</p>
           ${all.habits.length ? "" : `<button type="button" class="btn ghost block mt" data-act="addHabit">${icon("plus")}Ajouter une habitude</button>`}</div>`}

      <p class="section-title">Objectifs prioritaires</p>
      ${priority.length ? `<div class="list">${priority.map(g => {
        const p = goalProgress(g);
        return `<a class="row link goal-mini" href="#/objectif/${encodeURIComponent(g.id)}">
          <div><b>${esc(g.title)}</b>${hbar(p)}<small>${p} %${g.deadline ? ` · échéance ${shortDate(g.deadline)}` : ""}</small></div>
          <span class="chev">${icon("chevronRight")}</span></a>`;
      }).join("")}</div>`
        : `<a class="card soft link-card" href="#/objectifs"><p>Aucun objectif en cours. Fixe-toi un cap →</p></a>`}

      ${tasks.length ? `<p class="section-title">Prochaines tâches</p>
      <div class="list">${tasks.map(t => `<a class="row link" href="#/objectif/${encodeURIComponent(t.goal.id)}">
          <span class="ico">${icon("target")}</span>
          <div><b>${esc(t.step.title)}</b><small>${esc(t.goal.title)}</small></div>
          <span class="chev">${icon("chevronRight")}</span></a>`).join("")}</div>` : ""}

      ${active ? "" : `<a class="card focus-cta" href="#/focus">
        <span class="ico">${icon("timer")}</span>
        <div><b>Mode Focus</b><small>Lance une session de concentration</small></div>
        <span class="chev">${icon("play")}</span>
      </a>`}

      <p class="section-title">Ma semaine</p>
      <div class="grid-3">
        <div class="card soft stat"><b>${week.due ? week.rate + "%" : "—"}</b><small>Régularité</small></div>
        <div class="card soft stat"><b>${week.done}</b><small>Habitudes faites</small></div>
        <div class="card soft stat"><b>${formatMinutes(focusWeek)}</b><small>Focus</small></div>
      </div>
      ${stepsWeek ? `<p class="hint">${plural(stepsWeek, "étape d'objectif terminée", "étapes d'objectifs terminées")} cette semaine.</p>` : ""}
      <a class="btn ghost block mt" href="#/bilan">${icon("calendar")}Voir le bilan de la semaine</a>`;
  },
  mount(root) {
    onActions(root, { toggle: toggleHandler, addHabit });
  }
};
