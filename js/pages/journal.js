// Journal personnel.
import * as db from "../db.js";
import { icon } from "../icons.js";
import { esc, dayKey, longDate } from "../util.js";
import { MOODS } from "../data.js";
import { formSheet, toast } from "../ui.js";
import { head, addBtn, empty, back, onActions } from "./common.js";

const fields = [
  { name: "date", label: "Date", type: "date", required: true },
  { name: "mood", label: "État d'esprit", type: "select", required: true, options: MOODS.map(m => ({ value: m.value, label: `${m.emoji}  ${m.label}` })), default: 4 },
  { name: "proud", label: "Ce dont je suis fier aujourd'hui", type: "textarea", rows: 3 },
  { name: "improve", label: "Ce que j'aurais pu améliorer", type: "textarea", rows: 3 },
  { name: "ideas", label: "Idées et réflexions", type: "textarea", rows: 4 }
];
export const moodOf = v => MOODS.find(m => m.value === Number(v)) || MOODS[2];

const clean = (v) => ({ ...v, mood: Number(v.mood) });
const hasText = (v) => v.proud || v.improve || v.ideas;

export async function addJournalEntry() {
  const v = await formSheet({ title: "Nouvelle entrée", fields, values: { date: dayKey() }, submitLabel: "Enregistrer" });
  if (!v || v === "delete") return;
  if (!hasText(v)) { toast("Écris au moins une ligne pour enregistrer l'entrée.", "error"); return; }
  await db.put("journal", clean(v));
  toast("Entrée enregistrée.", "success");
}

const section = (t, txt) => txt ? `<div class="j-sec"><small>${t}</small><p class="prewrap">${esc(txt)}</p></div>` : "";

export const journalView = {
  title: "Journal",
  tab: "profil",
  async render() {
    const entries = (await db.getAll("journal")).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || "").localeCompare(a.createdAt || ""));
    const add = addBtn("add", "Nouvelle entrée");
    const top = `${back("#/profil", "Profil")}${head("Profil", "Journal", "Prends quelques minutes pour faire le point.", add)}`;
    if (!entries.length) return top + empty("pen", "Journal vide", "Écris ta première entrée : ta fierté du jour, ce que tu peux améliorer, ton état d'esprit.",
      `<button type="button" class="btn primary" data-act="add">${icon("plus")}Écrire aujourd'hui</button>`);
    const todayDone = entries.some(e => e.date === dayKey());
    return `${top}
      ${todayDone ? "" : `<button type="button" class="btn primary block" data-act="add">${icon("pen")}Écrire l'entrée d'aujourd'hui</button><div class="mt"></div>`}
      <div class="list">${entries.map(e => {
        const m = moodOf(e.mood);
        return `<button type="button" class="card journal-entry" data-act="edit" data-id="${esc(e.id)}">
          <div class="j-head"><b>${esc(longDate(e.date))}</b><span class="mood" title="${esc(m.label)}">${m.emoji}</span></div>
          ${section("Fierté", e.proud)}${section("À améliorer", e.improve)}${section("Idées", e.ideas)}
        </button>`;
      }).join("")}</div>`;
  },
  mount(root) {
    onActions(root, {
      add: addJournalEntry,
      edit: async (el) => {
        const e = await db.get("journal", el.dataset.id);
        if (!e) return;
        const v = await formSheet({ title: "Modifier l'entrée", fields, values: e, deletable: true });
        if (!v) return;
        if (v === "delete") { await db.remove("journal", e.id); toast("Entrée supprimée."); return; }
        await db.put("journal", { ...e, ...clean(v) });
        toast("Entrée modifiée.", "success");
      }
    });
  }
};
