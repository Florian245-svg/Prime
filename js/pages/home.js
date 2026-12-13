// Accueil : mot du jour, 4 carrés de progression, tâches du jour, révision du jour.
import * as db from "../db.js";
import { esc, dayKey, todayLabel, greeting, plural } from "../util.js";
import { icon } from "../icons.js";
import { loadCategories, CORE, catProgress, catOf, dailyQuote, dailyPick, sortTasks } from "../data.js";
import { bar, empty } from "./common.js";
import { taskRow, taskForm, bindTasks } from "./taskui.js";

let ctx = null;

export default {
  async render() {
    const [cats, tasks, objectives, learn] = await Promise.all([
      loadCategories(), db.getAll("tasks"), db.getAll("objectives"), db.getAll("learn")]);
    const today = dayKey();
    const todays = sortTasks(tasks.filter(t => t.date === today || (!t.done && t.date < today)));
    const left = todays.filter(t => !t.done).length;
    const review = dailyPick(learn.filter(l => l.kind !== "fiche"), "rev");
    ctx = { cats, tasks };

    const squares = CORE.map(core => {
      const c = cats.find(x => x.id === core.id) || core;
      const p = catProgress(objectives, c.id);
      return `
        <a class="card square" href="#/objectifs/${esc(c.id)}" style="--c:${esc(c.color)}">
          <span class="sq-name"><i class="cat-dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</span>
          <b>${Math.round(p.value * 100)}<small>%</small></b>
          ${bar(p.value, c.color)}
          <small class="sq-meta">${p.count ? `${p.done}/${plural(p.count, "objectif")}` : "Aucun objectif"}</small>
        </a>`;
    }).join("");

    return `
      <div class="brand-row">
        <div class="brand"><img src="icon-192.png" alt=""><div><b>PRIME</b><small>BECOME YOUR BEST SELF</small></div></div>
        <a class="icon-btn gear" href="#/reglages" aria-label="Réglages">${icon("settings")}</a>
      </div>
      <header class="page-head">
        <p class="eyebrow">${esc(todayLabel())}</p>
        <h1>${esc(greeting())} 👊</h1>
      </header>

      <div class="card quote"><span class="ico">${icon("sparkle")}</span><p>${esc(dailyQuote())}</p></div>

      <div class="grid-2 squares">${squares}</div>

      <div class="section-row">
        <h2 class="section-title">Aujourd'hui${todays.length ? ` · ${left ? `${left} à faire` : "tout est fait ✅"}` : ""}</h2>
        <button type="button" class="link-btn" data-act="add">${icon("plus")}Ajouter</button>
      </div>
      ${todays.length ? `<div class="list">${todays.map(t => taskRow(t, cats)).join("")}</div>`
        : empty("list", "Rien de prévu aujourd'hui", "Ajoute une tâche pour organiser ta journée.", `<button type="button" class="btn primary" data-act="add">${icon("plus")}Ajouter une tâche</button>`)}

      ${review ? `
        <h2 class="section-title">À réviser aujourd'hui</h2>
        <button type="button" class="card review" data-act="reveal" style="--c:${esc(catOf(cats, review.catId).color)}">
          <small><i class="cat-dot" style="background:${esc(catOf(cats, review.catId).color)}"></i>${esc(catOf(cats, review.catId).name)}</small>
          <b>${esc(review.front)}</b>
          <span class="answer prewrap" hidden>${esc(review.back || "")}</span>
          <em class="tap">Touche pour voir la réponse</em>
        </button>` : ""}
    `;
  },
  mount(root) {
    bindTasks(root, ctx.cats, ctx.tasks);
    root.querySelectorAll('[data-act="add"]').forEach(b => b.addEventListener("click", () => taskForm(ctx.cats)));
    root.querySelector('[data-act="reveal"]')?.addEventListener("click", e => {
      const card = e.currentTarget;
      card.querySelector(".answer").hidden = false;
      card.querySelector(".tap").hidden = true;
    });
  }
};
