// Knowledge Hub : anglais, psychologie, culture & économie, lecture.
import * as db from "../db.js";
import { icon } from "../icons.js";
import { esc, plural } from "../util.js";
import { BOOK_STATUS } from "../data.js";
import { formSheet, toast } from "../ui.js";
import { head, addBtn, empty, back, onActions } from "./common.js";

const state = { vocabFilter: "tous", theme: { psy: "tous", culture: "tous" } };

// ---------- Configuration des notes (psychologie / culture) ----------
const NOTE_SECTIONS = {
  psychologie: {
    section: "psy", eyebrow: "Knowledge", title: "Psychologie", sub: "Tes notes, organisées par thème.", icon: "brain",
    fields: (themes) => [
      { name: "title", label: "Titre", required: true, placeholder: "Ex. : Biais de confirmation" },
      { name: "theme", label: "Thème", required: true, placeholder: "Ex. : Biais cognitifs", list: themes },
      { name: "content", label: "Contenu", type: "textarea", rows: 7, required: true }
    ],
    newLabel: "Nouvelle note", emptyText: "Crée ta première note de psychologie et range-la par thème."
  },
  culture: {
    section: "culture", eyebrow: "Knowledge", title: "Culture & économie", sub: "Concepts et définitions à retenir.", icon: "bulb",
    fields: (themes) => [
      { name: "title", label: "Concept", required: true, placeholder: "Ex. : Inflation" },
      { name: "theme", label: "Catégorie", required: true, placeholder: "Ex. : Économie", list: themes },
      { name: "content", label: "Définition", type: "textarea", rows: 6, required: true }
    ],
    newLabel: "Nouveau concept", emptyText: "Enregistre ton premier concept avec sa définition."
  }
};

const vocabFields = [
  { name: "word", label: "Mot ou expression (anglais)", required: true, placeholder: "Ex. : to achieve" },
  { name: "translation", label: "Traduction", required: true, placeholder: "Ex. : accomplir, atteindre" },
  { name: "example", label: "Exemple de phrase", type: "textarea", rows: 2, placeholder: "Ex. : She achieved her goals." }
];

const bookFields = [
  { name: "title", label: "Titre", required: true },
  { name: "author", label: "Auteur" },
  { name: "status", label: "Statut", type: "select", required: true, options: BOOK_STATUS, default: "a-lire" },
  { name: "notes", label: "Notes personnelles", type: "textarea", rows: 6 }
];

const searchBox = (ph) => `<div class="search"><span class="ico">${icon("search")}</span><input class="input" type="search" data-search placeholder="${esc(ph)}" aria-label="${esc(ph)}"></div>`;

// Filtre instantané des éléments affichés (sans recharger la page).
function bindSearch(root) {
  const input = root.querySelector("[data-search]");
  if (!input) return;
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    root.querySelectorAll("[data-text]").forEach(el => { el.hidden = q && !el.dataset.text.includes(q); });
  });
}

// ---------- Hub ----------
export const knowledgeView = {
  title: "Knowledge",
  async render() {
    const [vocab, notes, books] = await Promise.all([db.getAll("vocab"), db.getAll("notes"), db.getAll("books")]);
    const learned = vocab.filter(v => v.learned).length;
    const psy = notes.filter(n => n.section === "psy").length;
    const cult = notes.filter(n => n.section === "culture").length;
    const reading = books.filter(b => b.status === "en-cours").length;
    const row = (href, ic, t, sub) => `<a class="row link" href="${href}"><span class="ico">${icon(ic)}</span><div><b>${t}</b><small>${sub}</small></div><span class="chev">${icon("chevronRight")}</span></a>`;
    return `${head("Knowledge Hub", "Knowledge", "Ton espace pour apprendre et retenir.")}
      <div class="list">
        ${row("#/knowledge/anglais", "globe", "Anglais", vocab.length ? `${plural(vocab.length, "mot")} · ${learned} appris` : "Vocabulaire, traductions, exemples")}
        ${row("#/knowledge/psychologie", "brain", "Psychologie", psy ? plural(psy, "note") : "Notes organisées par thème")}
        ${row("#/knowledge/culture", "bulb", "Culture & économie", cult ? plural(cult, "concept") : "Concepts et définitions")}
        ${row("#/knowledge/lecture", "library", "Lecture", books.length ? `${plural(books.length, "livre")}${reading ? ` · ${reading} en cours` : ""}` : "À lire, en cours, terminés")}
      </div>`;
  }
};

// ---------- Sous-pages ----------
async function englishPage() {
  const vocab = (await db.getAll("vocab")).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  const add = addBtn("addVocab", "Ajouter un mot");
  const top = `${back("#/knowledge", "Knowledge")}${head("Knowledge", "Anglais", vocab.length ? `${plural(vocab.length, "mot")} · ${vocab.filter(v => v.learned).length} appris` : "Construis ton vocabulaire.", add)}`;
  if (!vocab.length) return top + empty("globe", "Aucun mot", "Ajoute ton premier mot avec sa traduction et un exemple.", `<button type="button" class="btn primary" data-act="addVocab">${icon("plus")}Ajouter un mot</button>`);
  const f = state.vocabFilter;
  const list = vocab.filter(v => f === "tous" || (f === "appris" ? v.learned : !v.learned));
  const chips = [["tous", "Tous"], ["apprendre", "À apprendre"], ["appris", "Appris"]];
  return `${top}
    <div class="chips">${chips.map(([v, l]) => `<button type="button" class="chip${v === f ? " on" : ""}" data-act="vocabFilter" data-v="${v}">${l}</button>`).join("")}</div>
    ${searchBox("Rechercher un mot…")}
    <div class="list">${list.map(v => `<div class="vocab${v.learned ? " learned" : ""}" data-text="${esc((v.word + " " + v.translation + " " + (v.example || "")).toLowerCase())}">
      <button type="button" class="vocab-main" data-act="editVocab" data-id="${esc(v.id)}">
        <b>${esc(v.word)}</b><span>${esc(v.translation)}</span>
        ${v.example ? `<i>« ${esc(v.example)} »</i>` : ""}
      </button>
      <button type="button" class="check${v.learned ? " on" : ""}" data-act="learn" data-id="${esc(v.id)}" aria-pressed="${!!v.learned}" aria-label="${v.learned ? "Marquer à apprendre" : "Marquer comme appris"} : ${esc(v.word)}">${icon("tick")}</button>
    </div>`).join("") || '<div class="card soft"><p>Aucun mot dans cette liste.</p></div>'}</div>`;
}

async function notesPage(key) {
  const cfg = NOTE_SECTIONS[key];
  const notes = (await db.getAll("notes")).filter(n => n.section === cfg.section).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  const add = addBtn("addNote", cfg.newLabel);
  const top = `${back("#/knowledge", "Knowledge")}${head(cfg.eyebrow, cfg.title, cfg.sub, add)}`;
  if (!notes.length) return top + empty(cfg.icon, "Rien pour l'instant", cfg.emptyText, `<button type="button" class="btn primary" data-act="addNote">${icon("plus")}${esc(cfg.newLabel)}</button>`);
  const themes = [...new Set(notes.map(n => n.theme || "Sans thème"))].sort((a, b) => a.localeCompare(b, "fr"));
  let t = state.theme[cfg.section];
  if (t !== "tous" && !themes.includes(t)) t = state.theme[cfg.section] = "tous";
  const shown = themes.filter(x => t === "tous" || x === t);
  return `${top}
    <div class="chips">${["tous", ...themes].map(x => `<button type="button" class="chip${x === t ? " on" : ""}" data-act="theme" data-v="${esc(x)}">${x === "tous" ? "Tous" : esc(x)}</button>`).join("")}</div>
    ${searchBox("Rechercher…")}
    ${shown.map(th => `<p class="section-title">${esc(th)}</p><div class="list">
      ${notes.filter(n => (n.theme || "Sans thème") === th).map(n => `<button type="button" class="note" data-act="editNote" data-id="${esc(n.id)}" data-text="${esc((n.title + " " + n.content + " " + th).toLowerCase())}">
        <b>${esc(n.title)}</b><span>${esc(n.content)}</span></button>`).join("")}</div>`).join("")}`;
}

async function readingPage() {
  const books = (await db.getAll("books")).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  const add = addBtn("addBook", "Ajouter un livre");
  const top = `${back("#/knowledge", "Knowledge")}${head("Knowledge", "Lecture", books.length ? `${books.filter(b => b.status === "termine").length} terminé(s) sur ${books.length}` : "Ta bibliothèque personnelle.", add)}`;
  if (!books.length) return top + empty("library", "Aucun livre", "Ajoute un livre à lire, en cours ou terminé.", `<button type="button" class="btn primary" data-act="addBook">${icon("plus")}Ajouter un livre</button>`);
  const order = ["en-cours", "a-lire", "termine"];
  return `${top}${order.map(st => {
    const list = books.filter(b => b.status === st);
    if (!list.length) return "";
    return `<p class="section-title">${esc(BOOK_STATUS.find(s => s.value === st).label)} (${list.length})</p><div class="list">
      ${list.map(b => `<button type="button" class="note book" data-act="editBook" data-id="${esc(b.id)}">
        <b>${esc(b.title)}</b>${b.author ? `<small>${esc(b.author)}</small>` : ""}${b.notes ? `<span>${esc(b.notes)}</span>` : ""}</button>`).join("")}</div>`;
  }).join("")}`;
}

export const knowledgeSubView = {
  title: "Knowledge",
  tab: "knowledge",
  async render([section]) {
    if (section === "anglais") return englishPage();
    if (section === "lecture") return readingPage();
    if (NOTE_SECTIONS[section]) return notesPage(section);
    return knowledgeView.render();
  },
  mount(root, rerender, [section]) {
    bindSearch(root);
    const cfg = NOTE_SECTIONS[section];
    const themesOf = async () => [...new Set((await db.getAll("notes")).filter(n => n.section === cfg.section).map(n => n.theme).filter(Boolean))];
    const editRecord = async (store, id, fields, title, okMsg) => {
      const rec = await db.get(store, id);
      if (!rec) return;
      const v = await formSheet({ title, fields, values: rec, deletable: true });
      if (!v) return;
      if (v === "delete") { await db.remove(store, id); toast("Supprimé."); return; }
      await db.put(store, { ...rec, ...v });
      toast(okMsg, "success");
    };
    onActions(root, {
      vocabFilter: (el) => { state.vocabFilter = el.dataset.v; rerender(); },
      theme: (el) => { state.theme[cfg.section] = el.dataset.v; rerender(); },
      addVocab: async () => {
        const v = await formSheet({ title: "Nouveau mot", fields: vocabFields, submitLabel: "Ajouter" });
        if (v && v !== "delete") { await db.put("vocab", { ...v, learned: false }); toast("Mot ajouté.", "success"); }
      },
      editVocab: (el) => editRecord("vocab", el.dataset.id, vocabFields, "Modifier le mot", "Mot modifié."),
      learn: async (el) => {
        const v = await db.get("vocab", el.dataset.id);
        if (v) await db.put("vocab", { ...v, learned: !v.learned, learnedAt: !v.learned ? new Date().toISOString() : null });
      },
      addNote: async () => {
        const v = await formSheet({ title: cfg.newLabel, fields: cfg.fields(await themesOf()), submitLabel: "Enregistrer",
          values: state.theme[cfg.section] !== "tous" ? { theme: state.theme[cfg.section] } : {} });
        if (v && v !== "delete") { await db.put("notes", { ...v, section: cfg.section }); toast("Enregistré.", "success"); }
      },
      editNote: async (el) => editRecord("notes", el.dataset.id, cfg.fields(await themesOf()), "Modifier", "Modifié."),
      addBook: async () => {
        const v = await formSheet({ title: "Nouveau livre", fields: bookFields, submitLabel: "Ajouter" });
        if (v && v !== "delete") { await db.put("books", { ...v, finishedAt: v.status === "termine" ? new Date().toISOString() : null }); toast("Livre ajouté.", "success"); }
      },
      editBook: async (el) => {
        const rec = await db.get("books", el.dataset.id);
        if (!rec) return;
        const v = await formSheet({ title: "Modifier le livre", fields: bookFields, values: rec, deletable: true });
        if (!v) return;
        if (v === "delete") { await db.remove("books", rec.id); toast("Livre supprimé."); return; }
        const finishedAt = v.status === "termine" ? (rec.finishedAt || new Date().toISOString()) : null;
        await db.put("books", { ...rec, ...v, finishedAt });
        toast("Livre modifié.", "success");
      }
    });
  }
};
