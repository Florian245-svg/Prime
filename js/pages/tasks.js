// Tâches : bande des jours, tâches du jour choisi, tâches à venir.
import * as db from "../db.js";
import { esc, dayKey, parseDay, addDays, longDate } from "../util.js";
import { icon } from "../icons.js";
import { loadCategories, sortTasks, tasksOn, nextOccurrence } from "../data.js";
import { head, addBtn, empty, catChips } from "./common.js";
import { taskRow, taskForm, bindTasks } from "./taskui.js";

let ctx = null;
let filter = "";
const DAYS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

export default {
  async render(params) {
    const [cats, all] = await Promise.all([loadCategories(), db.getAll("tasks")]);
    const today = dayKey();
    const sel = /^\d{4}-\d{2}-\d{2}$/.test(params[0] || "") ? params[0] : today;
    const tasks = filter ? all.filter(t => t.catId === filter) : all;
    ctx = { cats, tasks: all, sel };

    // 3 jours avant, 17 jours après le jour choisi.
    const start = addDays(parseDay(sel < today ? sel : today), -3);
    const strip = Array.from({ length: 21 }, (_, i) => {
      const d = addDays(start, i), k = dayKey(d);
      const n = tasksOn(tasks, k).filter(t => !t.done).length;
      return `<a class="day-pill ${k === sel ? "on" : ""} ${k === today ? "today" : ""}" href="#/taches/${k}" ${k === sel ? 'aria-current="date"' : ""}>
        <small>${DAYS[d.getDay()]}</small><b>${d.getDate()}</b><i class="${n ? "has" : ""}"></i></a>`;
    }).join("");

    const ofDay = sortTasks(tasksOn(tasks, sel));
    const late = sel === today ? sortTasks(tasks.filter(t => !t.repeat && !t.done && t.date < today)) : [];
    const nextDay = dayKey(addDays(parseDay(sel), 1));
    const upcoming = sortTasks(tasks.map(t => nextOccurrence(t, nextDay)).filter(t => t && !t.done)).slice(0, 15);

    return `
      ${head("Organisation", "Tâches", addBtn("add", "Ajouter une tâche"))}
      <div class="day-strip">${strip}</div>
      ${catChips(cats, filter)}
      <div class="section-row"><h2 class="section-title">${sel === today ? "Aujourd'hui" : esc(longDate(sel))}</h2>
        ${sel !== today ? `<a class="link-btn" href="#/taches">Aujourd'hui</a>` : ""}</div>
      ${late.length ? `<div class="list mb">${late.map(t => taskRow(t, cats)).join("")}</div>` : ""}
      ${ofDay.length ? `<div class="list">${ofDay.map(t => taskRow(t, cats)).join("")}</div>`
        : empty("calendar", "Aucune tâche ce jour-là", "Touche + pour en ajouter une.", `<button type="button" class="btn primary" data-act="add">${icon("plus")}Ajouter une tâche</button>`)}
      ${upcoming.length ? `<h2 class="section-title">À venir</h2><div class="list">${upcoming.map(t => taskRow(t, cats, { showDate: true })).join("")}</div>` : ""}
    `;
  },
  mount(root, refresh) {
    bindTasks(root, ctx.cats, ctx.tasks);
    root.querySelectorAll('[data-act="add"]').forEach(b => b.addEventListener("click", () => taskForm(ctx.cats, null, { date: ctx.sel })));
    root.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.cat; refresh(); }));
    const strip = root.querySelector(".day-strip"), on = root.querySelector(".day-pill.on");
    if (strip && on) strip.scrollLeft = on.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + on.clientWidth / 2;
  }
};
