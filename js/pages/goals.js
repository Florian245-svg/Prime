// Module Objectifs : annuels, mensuels, hebdomadaires, avec étapes.
import * as db from "../db.js";
import { icon } from "../icons.js";
import { esc, shortDate, longDate, dayKey, plural } from "../util.js";
import { CATEGORIES, catColor, GOAL_LEVELS, PRIORITIES, GOAL_STATUS, goalProgress, saveGoal, sortGoals } from "../data.js";
import { ring, hbar } from "../charts.js";
import { formSheet, toast, confirmDialog } from "../ui.js";
import { head, addBtn, empty, back, notFound, onActions, catDot } from "./common.js";

const label = (list, v) => list.find(x => x.value === v)?.label || v;
let levelFilter = "tous";

const goalFields = (isEdit) => [
  { name: "title", label: "Titre", required: true, placeholder: "Ex. : Atteindre 80 kg" },
  { name: "description", label: "Description", type: "textarea", placeholder: "Pourquoi cet objectif compte pour toi" },
  { name: "level", label: "Niveau", type: "select", required: true, options: GOAL_LEVELS, default: "mensuel" },
  { name: "category", label: "Catégorie", type: "select", required: true, options: CATEGORIES.map(c => ({ value: c, label: c })), default: "Discipline" },
  { name: "priority", label: "Priorité", type: "select", required: true, options: PRIORITIES, default: "moyenne" },
  { name: "deadline", label: "Échéance", type: "date" },
  ...(isEdit ? [{ name: "status", label: "Statut", type: "select", required: true, options: GOAL_STATUS }] : [])
];

async function addGoal() {
  const v = await formSheet({ title: "Nouvel objectif", fields: goalFields(false), submitLabel: "Créer", values: levelFilter !== "tous" ? { level: levelFilter } : {} });
  if (!v || v === "delete") return;
  const g = await saveGoal({ ...v, status: "en-cours", steps: [], progress: 0 });
  toast("Objectif créé.", "success");
  location.hash = `#/objectif/${encodeURIComponent(g.id)}`;
}

const deadlineInfo = (g) => {
  if (!g.deadline) return "";
  const late = g.status !== "termine" && g.deadline < dayKey();
  return `<span class="${late ? "late" : ""}">${late ? "En retard · " : "Échéance "}${shortDate(g.deadline)}</span>`;
};

const goalCard = (g) => {
  const p = goalProgress(g);
  const steps = g.steps || [];
  return `<a class="card goal link-card" href="#/objectif/${encodeURIComponent(g.id)}">
    <div class="goal-top">
      <span class="tag">${esc(label(GOAL_LEVELS, g.level))}</span>
      ${g.priority === "haute" ? '<span class="tag hot">Priorité haute</span>' : ""}
      ${g.status === "en-pause" ? '<span class="tag">En pause</span>' : ""}
      <b class="goal-pct">${p}%</b>
    </div>
    <h3>${esc(g.title)}</h3>
    ${hbar(p, g.status === "termine" ? "var(--ok)" : "var(--accent)")}
    <small class="goal-meta">${catDot(catColor(g.category))}${esc(g.category)}${steps.length ? ` · ${steps.filter(s => s.done).length}/${steps.length} étapes` : ""} ${deadlineInfo(g) ? "· " + deadlineInfo(g) : ""}</small>
  </a>`;
};

export const goalsView = {
  title: "Objectifs",
  async render() {
    const goals = await db.getAll("goals");
    const add = addBtn("add", "Créer un objectif");
    if (!goals.length) return `${head("Vision", "Objectifs", "Annuels, mensuels et hebdomadaires.", add)}
      ${empty("target", "Aucun objectif", "Crée ton premier objectif, découpe-le en étapes et suis ta progression.",
        `<button type="button" class="btn primary" data-act="add">${icon("plus")}Créer un objectif</button>`)}`;
    const filtered = levelFilter === "tous" ? goals : goals.filter(g => g.level === levelFilter);
    const current = sortGoals(filtered.filter(g => g.status !== "termine"));
    const done = filtered.filter(g => g.status === "termine").sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || ""));
    const chips = [{ value: "tous", label: "Tous" }, ...GOAL_LEVELS.map(l => ({ ...l, label: l.value === "hebdo" ? "Hebdo" : l.label + "s" }))];
    return `${head("Vision", "Objectifs", `${plural(goals.filter(g => g.status !== "termine").length, "objectif en cours", "objectifs en cours")}`, add)}
      <div class="chips" role="tablist">${chips.map(c => `<button type="button" role="tab" class="chip${c.value === levelFilter ? " on" : ""}" aria-selected="${c.value === levelFilter}" data-act="filter" data-v="${c.value}">${esc(c.label)}</button>`).join("")}</div>
      <p class="section-title">En cours</p>
      ${current.length ? current.map(goalCard).join("") : `<div class="card soft"><p>Aucun objectif en cours${levelFilter !== "tous" ? " à ce niveau" : ""}.</p></div>`}
      ${done.length ? `<p class="section-title">Terminés (${done.length})</p>${done.map(goalCard).join("")}` : ""}`;
  },
  mount(root, rerender) {
    onActions(root, {
      add: addGoal,
      filter: (el) => { levelFilter = el.dataset.v; rerender(); }
    });
  }
};

export const goalDetailView = {
  title: "Objectif",
  tab: "objectifs",
  async render([id]) {
    const g = await db.get("goals", id);
    if (!g) return notFound("#/objectifs", "Objectifs");
    const p = goalProgress(g);
    const steps = g.steps || [];
    const isDone = g.status === "termine";
    return `${back("#/objectifs", "Objectifs")}
      ${head(`${label(GOAL_LEVELS, g.level)} · ${g.category}`, g.title, "", `<button type="button" class="btn-add ghost" data-act="edit" aria-label="Modifier">${icon("edit")}</button>`)}
      <div class="card hero">
        ${ring(p, { sub: isDone ? "terminé" : "progression" })}
        <div>
          <p class="tags"><span class="tag${g.priority === "haute" ? " hot" : ""}">Priorité ${esc(label(PRIORITIES, g.priority).toLowerCase())}</span> <span class="tag">${esc(label(GOAL_STATUS, g.status))}</span></p>
          <p>${g.deadline ? `Échéance : ${esc(longDate(g.deadline))}` : "Pas d'échéance"}</p>
          <p class="muted small">Créé le ${esc(shortDate(g.createdAt))}${g.completedAt ? ` · terminé le ${esc(shortDate(g.completedAt))}` : ""}</p>
        </div>
      </div>
      ${g.description ? `<div class="card soft"><p class="prewrap">${esc(g.description)}</p></div>` : ""}

      <p class="section-title">Étapes ${steps.length ? `(${steps.filter(s => s.done).length}/${steps.length})` : ""}</p>
      <div class="list">
        ${steps.map(s => `<div class="habit${s.done ? " done" : ""}">
          <button type="button" class="check${s.done ? " on" : ""}" data-act="step" data-id="${esc(s.id)}" aria-pressed="${!!s.done}" aria-label="${s.done ? "Rouvrir" : "Terminer"} l'étape ${esc(s.title)}">${icon("tick")}</button>
          <div class="habit-main"><b>${esc(s.title)}</b>${s.doneAt ? `<small>Fait le ${esc(shortDate(s.doneAt))}</small>` : ""}</div>
          <button type="button" class="icon-btn" data-act="delStep" data-id="${esc(s.id)}" aria-label="Supprimer l'étape ${esc(s.title)}">×</button>
        </div>`).join("")}
      </div>
      <form class="add-inline" data-form="step">
        <input class="input" name="step" placeholder="Ajouter une étape…" aria-label="Nouvelle étape" autocomplete="off" maxlength="200">
        <button type="submit" class="btn primary" aria-label="Ajouter l'étape">${icon("plus")}</button>
      </form>
      ${!steps.length && !isDone ? `<p class="hint">Sans étapes, tu peux régler la progression à la main.</p>
        <button type="button" class="btn ghost block" data-act="manual">Mettre à jour la progression (${p} %)</button>` : ""}

      <button type="button" class="btn ${isDone ? "ghost" : "primary"} block mt" data-act="status">${isDone ? "Rouvrir l'objectif" : `${icon("tick")}Marquer comme terminé`}</button>`;
  },
  mount(root, rerender, [id]) {
    const get = () => db.get("goals", id);
    onActions(root, {
      edit: async () => {
        const g = await get();
        const v = await formSheet({ title: "Modifier l'objectif", fields: goalFields(true), values: g, deletable: true });
        if (!v) return;
        if (v === "delete") { await db.remove("goals", id); toast("Objectif supprimé."); location.hash = "#/objectifs"; return; }
        await saveGoal({ ...g, ...v });
        toast("Objectif modifié.", "success");
      },
      step: async (el) => {
        const g = await get();
        g.steps = g.steps.map(s => s.id === el.dataset.id ? { ...s, done: !s.done, doneAt: !s.done ? new Date().toISOString() : null } : s);
        if (g.steps.length && g.steps.every(s => s.done) && g.status !== "termine") {
          await saveGoal(g);
          if (await confirmDialog({ title: "Toutes les étapes sont faites 🎉", html: "<p>Marquer l'objectif comme terminé ?</p>", confirmLabel: "Terminer" }))
            await saveGoal({ ...(await get()), status: "termine" });
          return;
        }
        await saveGoal(g);
      },
      delStep: async (el) => {
        const g = await get();
        const s = g.steps.find(x => x.id === el.dataset.id);
        if (!s || !(await confirmDialog({ title: "Supprimer cette étape ?", html: `<p>${esc(s.title)}</p>`, confirmLabel: "Supprimer", danger: true }))) return;
        g.steps = g.steps.filter(x => x.id !== s.id);
        await saveGoal(g);
      },
      manual: async () => {
        const g = await get();
        const v = await formSheet({ title: "Progression", fields: [{ name: "progress", label: "Avancement", type: "range", min: 0, max: 100, step: 5 }], values: { progress: goalProgress(g) } });
        if (!v || v === "delete") return;
        await saveGoal({ ...g, progress: v.progress, status: v.progress >= 100 ? "termine" : g.status });
      },
      status: async () => {
        const g = await get();
        await saveGoal({ ...g, status: g.status === "termine" ? "en-cours" : "termine" });
        toast(g.status === "termine" ? "Objectif rouvert." : "Objectif terminé. Bravo !", "success");
      }
    });
    root.querySelector('[data-form="step"]')?.addEventListener("submit", async e => {
      e.preventDefault();
      const input = e.target.elements.step;
      const title = input.value.trim();
      if (!title) return;
      const g = await get();
      g.steps = [...(g.steps || []), { id: db.uid(), title, done: false }];
      await saveGoal(g);
      setTimeout(() => root.querySelector('[data-form="step"] input')?.focus(), 50);
    });
  }
};
