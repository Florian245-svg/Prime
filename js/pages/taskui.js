// Tâches : affichage d'une ligne et formulaire (partagés par l'accueil et la page Tâches).
import * as db from "../db.js";
import { esc, dayKey, shortDate } from "../util.js";
import { icon } from "../icons.js";
import { catOf, toggleTask, REPEATS, repeatLabel } from "../data.js";
import { formSheet, toast } from "../ui.js";
import { catOptions } from "./common.js";

export function taskRow(t, cats, { showDate = false } = {}) {
  const c = catOf(cats, t.catId);
  const late = !t.repeat && !t.done && t.date < dayKey();
  const meta = [
    showDate || late ? `<span class="${late ? "late" : ""}">${late ? "En retard · " : ""}${esc(shortDate(t.date))}</span>` : "",
    t.time ? `<span>${icon("clock")}${esc(t.time)}</span>` : "",
    t.repeat ? `<span>${icon("repeat")}${esc(repeatLabel(t))}</span>` : "",
    t.remind && t.time ? `<span class="bell">${icon("bell")}</span>` : "",
    `<span><i class="cat-dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</span>`
  ].filter(Boolean).join("");
  return `
    <div class="habit task ${t.done ? "done" : ""}" style="--c:${esc(c.color)}">
      <button type="button" class="check ${t.done ? "on" : ""}" data-toggle="${esc(t.id)}|${esc(t.occ || t.date)}" aria-pressed="${t.done}" aria-label="${t.done ? "Décocher" : "Cocher"} ${esc(t.title)}">${icon("tick")}</button>
      <button type="button" class="habit-main" data-edit-task="${esc(t.id)}">
        <b>${esc(t.title)}</b><small class="meta">${meta}</small>
      </button>
    </div>`;
}

export async function taskForm(cats, task = null, defaults = {}) {
  const v = task || { date: dayKey(), catId: cats[0]?.id, remind: true, repeat: "", ...defaults };
  const res = await formSheet({
    title: task ? "Modifier la tâche" : "Nouvelle tâche",
    values: v,
    deletable: !!task,
    fields: [
      { name: "title", label: "Tâche", required: true, placeholder: "Ex. : Séance pecs, 20 min d'anglais…" },
      { name: "catId", label: "Catégorie", type: "colors", options: catOptions(cats) },
      { name: "date", label: "Date", type: "date", required: true, help: task?.repeat ? "Pour une tâche répétée : date de la première fois." : "" },
      { name: "repeat", label: "Récurrence", type: "select", options: REPEATS, noOpt: true },
      { name: "repeatDays", label: "Quels jours ?", type: "days", required: true, showIf: ["repeat", "days"] },
      { name: "time", label: "Heure", type: "time", help: "Avec une heure, tu peux recevoir un rappel." },
      { name: "remind", label: "Rappel", type: "toggle", text: "Me prévenir à l'heure de la tâche" }
    ]
  });
  if (!res) return;
  if (res === "delete") { await db.remove("tasks", task.id); toast(task.repeat ? "Tâche et ses répétitions supprimées" : "Tâche supprimée"); return; }
  if (res.repeat !== "days") delete res.repeatDays;
  const rec = { ...(task || { done: false }), ...res };
  if (!rec.catId) rec.catId = cats[0]?.id || "";
  await db.put("tasks", rec);
  toast(task ? "Tâche modifiée" : "Tâche ajoutée", "success");
}

// Branche les clics (cocher / modifier) d'une liste de tâches.
export function bindTasks(root, cats, tasks) {
  root.addEventListener("click", async e => {
    const tg = e.target.closest("[data-toggle]");
    if (tg) {
      tg.classList.toggle("on");
      const [id, k] = tg.dataset.toggle.split("|");
      const t = await toggleTask(id, k);
      if (t?.done) navigator.vibrate?.(15);
      return;
    }
    const ed = e.target.closest("[data-edit-task]");
    if (ed) {
      const t = tasks.find(x => x.id === ed.dataset.editTask);
      // On modifie toujours la tâche d'origine (et donc toutes ses répétitions).
      if (t) taskForm(cats, t);
    }
  });
}
