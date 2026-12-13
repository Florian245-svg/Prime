// Apprendre : ce que j'ai retenu, fiches de leçon, exercices par catégorie.
import * as db from "../db.js";
import { esc, plural, shortDate } from "../util.js";
import { icon } from "../icons.js";
import { loadCategories, catOf, LEARN_KINDS, pickQuiz } from "../data.js";
import { head, addBtn, empty, catChips, catOptions } from "./common.js";
import { formSheet, toast, confirmDialog } from "../ui.js";

let ctx = null;
let tab = "note";
let filter = "";
let search = "";

async function itemForm(cats, kind, item = null) {
  const k = LEARN_KINDS[kind];
  const res = await formSheet({
    title: item ? `Modifier la ${k.one}` : `Nouvelle ${k.one}`,
    values: item || { catId: filter || cats.find(c => c.id === "anglais")?.id || cats[0]?.id },
    deletable: !!item,
    fields: [
      { name: "catId", label: "Catégorie", type: "colors", options: catOptions(cats) },
      { name: "front", label: k.front, required: true, placeholder: kind === "note" ? "Ex. : to look forward to" : kind === "question" ? "Ex. : Que veut dire « biais de confirmation » ?" : "Ex. : Le present perfect" },
      { name: "back", label: k.back, type: "textarea", rows: kind === "fiche" ? 10 : 3, required: kind !== "note", placeholder: kind === "note" ? "Ex. : avoir hâte de" : "" }
    ]
  });
  if (!res) return false;
  if (res === "delete") { await db.remove("learn", item.id); toast("Supprimé"); return true; }
  await db.put("learn", { ...(item || { kind, known: 0, missed: 0 }), ...res, catId: res.catId || cats[0]?.id });
  toast(item ? "Modifié" : "Ajouté", "success");
  return true;
}

const itemCard = (it, cats) => {
  const c = catOf(cats, it.catId);
  return `<button type="button" class="note" data-item="${esc(it.id)}" style="--c:${esc(c.color)}">
    <small><i class="cat-dot" style="background:${esc(c.color)}"></i>${esc(c.name)}${it.kind === "fiche" ? ` · ${esc(shortDate(it.updatedAt || it.createdAt))}` : ""}</small>
    <b>${esc(it.front)}</b>${it.back ? `<span>${esc(it.back)}</span>` : ""}</button>`;
};

export default {
  async render(params) {
    if (LEARN_KINDS[params[0]] || params[0] === "exos") tab = params[0];
    qz = null; // un nouvel exercice repart de zéro
    const [cats, all] = await Promise.all([loadCategories(), db.getAll("learn")]);
    ctx = { cats, all };
    const tabs = [["note", "Retenu"], ["fiche", "Fiches"], ["exos", "Exos"]];
    const seg = `<div class="seg" role="tablist">${tabs.map(([k, l]) =>
      `<a role="tab" href="#/apprendre/${k}" class="${tab === k ? "on" : ""}" aria-selected="${tab === k}">${l}</a>`).join("")}</div>`;

    if (tab === "exos") {
      const stats = (await db.getSetting("quizStats", {})) || {};
      const questions = all.filter(i => i.kind === "question" && (!filter || i.catId === filter));
      const rows = cats.map(c => {
        const n = all.filter(i => i.catId === c.id).length;
        const st = stats[c.id];
        return `<div class="row exo-row" style="--c:${esc(c.color)}">
          <span class="ico" style="color:${esc(c.color)}">${icon("quiz")}</span>
          <div><b>${esc(c.name)}</b><small>${n ? plural(n, "carte") : "Rien à réviser"}${st ? ` · dernier score ${st.score}%` : ""}</small></div>
          ${n ? `<a class="btn primary sm" href="#/exo/${esc(c.id)}">Go</a>` : ""}</div>`;
      }).join("");
      return `
        ${head("Apprendre", "Exercices", addBtn("add-q", "Ajouter une question"))}
        ${seg}
        <p class="hint">Teste-toi sur tout ce que tu as noté dans une catégorie : ce que tu as retenu, tes fiches et tes questions.</p>
        <div class="list">${rows}</div>
        <div class="section-row"><h2 class="section-title">Mes questions</h2><button type="button" class="link-btn" data-act="add-q">${icon("plus")}Ajouter</button></div>
        ${catChips(cats, filter)}
        ${questions.length ? `<div class="list">${questions.map(i => itemCard(i, cats)).join("")}</div>`
          : `<p class="hint">Ajoute tes propres questions (avec la réponse) pour t'entraîner.</p>`}
      `;
    }

    const q = search.toLowerCase();
    const list = all.filter(i => i.kind === tab && (!filter || i.catId === filter) &&
      (!q || (i.front + " " + (i.back || "")).toLowerCase().includes(q)))
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
    const k = LEARN_KINDS[tab];
    return `
      ${head("Apprendre", tab === "note" ? "Ce que j'ai retenu" : "Fiches de leçon", addBtn("add", `Ajouter une ${k.one}`))}
      ${seg}
      ${catChips(cats, filter)}
      <label class="search"><span class="ico">${icon("search")}</span><input class="input" type="search" value="${esc(search)}" placeholder="Rechercher" aria-label="Rechercher"></label>
      ${list.length ? `<div class="list">${list.map(i => itemCard(i, cats)).join("")}</div>`
        : empty(tab === "note" ? "bulb" : "cards", search ? "Aucun résultat" : tab === "note" ? "Rien de noté pour l'instant" : "Aucune fiche",
          search ? "Essaie un autre mot." : tab === "note" ? "Un mot d'anglais, une idée de psycho, une leçon business : note ce que tu retiens." : "Crée une fiche pour chaque leçon que tu suis.",
          search ? "" : `<button type="button" class="btn primary" data-act="add">${icon("plus")}Ajouter</button>`)}
    `;
  },
  mount(root, refresh) {
    const { cats, all } = ctx;
    root.querySelectorAll('[data-act="add"]').forEach(b => b.addEventListener("click", () => itemForm(cats, tab)));
    root.querySelectorAll('[data-act="add-q"]').forEach(b => b.addEventListener("click", () => itemForm(cats, "question")));
    root.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.cat; refresh(); }));
    const s = root.querySelector('input[type="search"]');
    if (s) {
      let t;
      s.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { search = s.value; refresh(); requestAnimationFrame(() => { const n = document.querySelector('input[type="search"]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }); }, 250); });
    }
    root.addEventListener("click", async e => {
      const b = e.target.closest("[data-item]");
      if (!b) return;
      const it = all.find(i => i.id === b.dataset.item);
      if (!it) return;
      if (it.kind === "fiche") {
        const c = catOf(cats, it.catId);
        const edit = await confirmDialog({
          title: it.front, cancelLabel: "Fermer", confirmLabel: "Modifier",
          html: `<p class="muted small"><i class="cat-dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</p><div class="fiche-body prewrap">${esc(it.back)}</div>`
        });
        if (edit) itemForm(cats, "fiche", it);
      } else itemForm(cats, it.kind, it);
    });
  }
};

// ---------- Exercice ----------
let qz = null;
export const quiz = {
  async render(params) {
    const [cats, all] = await Promise.all([loadCategories(), db.getAll("learn")]);
    const c = catOf(cats, params[0]);
    if (!qz || qz.cat !== params[0]) {
      const items = pickQuiz(all.filter(i => i.catId === params[0]));
      qz = { cat: params[0], items, i: 0, shown: false, good: 0 };
    }
    const back = `<a class="back" href="#/apprendre/exos">${icon("chevronLeft")}Exercices</a>`;
    if (!qz.items.length) return back + empty("quiz", "Rien à réviser", "Ajoute d'abord des notes, des fiches ou des questions dans cette catégorie.");
    if (qz.i >= qz.items.length) {
      const score = Math.round((qz.good / qz.items.length) * 100);
      return `${back}
        <div class="card center quiz-end" style="--c:${esc(c.color)}">
          <p class="eyebrow">${esc(c.name)}</p>
          <b class="big-score" style="color:${esc(c.color)}">${score}%</b>
          <p>${qz.good} / ${qz.items.length} bonnes réponses</p>
          <p class="mt">${score >= 80 ? "Excellent, tu maîtrises ! 🔥" : score >= 50 ? "Pas mal, continue comme ça 💪" : "Chaque révision te fait progresser. Recommence demain !"}</p>
        </div>
        <button type="button" class="btn primary block" data-act="again">Recommencer</button>
        <a class="btn ghost block mt" href="#/apprendre/exos">Terminer</a>`;
    }
    const it = qz.items[qz.i];
    const kind = LEARN_KINDS[it.kind];
    const prompt = it.kind === "fiche" ? `Rappelle-toi l'essentiel de la fiche : <b>${esc(it.front)}</b>` : `<b>${esc(it.front)}</b>`;
    return `${back}
      <div class="quiz-top"><span style="color:${esc(c.color)}">${esc(c.name)}</span><span>${qz.i + 1} / ${qz.items.length}</span></div>
      <div class="bar"><i style="width:${(qz.i / qz.items.length) * 100}%;background:${esc(c.color)}"></i></div>
      <div class="card flash" style="--c:${esc(c.color)}">
        <small>${esc(kind.label)}</small>
        <p class="q">${prompt}</p>
        ${qz.shown ? `<div class="a prewrap">${esc(it.back || "(pas de réponse notée)")}</div>` : ""}
      </div>
      ${qz.shown ? `<div class="grid-2">
          <button type="button" class="btn ghost" data-ans="0">À revoir</button>
          <button type="button" class="btn primary" data-ans="1">Je savais ✓</button></div>`
        : `<button type="button" class="btn primary block" data-act="show">Voir la réponse</button>`}`;
  },
  mount(root, refresh) {
    root.querySelector('[data-act="show"]')?.addEventListener("click", () => { qz.shown = true; refresh(); });
    root.querySelector('[data-act="again"]')?.addEventListener("click", () => { qz = null; refresh(); });
    root.querySelectorAll("[data-ans]").forEach(b => b.addEventListener("click", async () => {
      const ok = b.dataset.ans === "1";
      const it = qz.items[qz.i];
      if (ok) qz.good++;
      qz.i++; qz.shown = false;
      if (qz.i >= qz.items.length) {
        const stats = (await db.getSetting("quizStats", {})) || {};
        stats[qz.cat] = { score: Math.round((qz.good / qz.items.length) * 100), at: new Date().toISOString() };
        await db.setSetting("quizStats", stats);
      }
      const cur = await db.get("learn", it.id);
      if (cur) { cur[ok ? "known" : "missed"] = (cur[ok ? "known" : "missed"] || 0) + 1; await db.put("learn", cur); }
      else refresh();
    }));
  },
  unmount() {}
};
