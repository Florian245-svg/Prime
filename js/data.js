// PRIME — logique métier : catégories, tâches, objectifs, apprentissage.
import * as db from "./db.js";
import { dayKey, parseDay, addDays, weekday } from "./util.js";

// Les 4 grandes catégories de l'accueil (toujours présentes).
export const CORE = [
  { id: "physique", name: "Physique", color: "#EF6461", order: 0 },
  { id: "anglais", name: "Anglais", color: "#4F9DF7", order: 1 },
  { id: "business", name: "Business", color: "#3FC98B", order: 2 },
  { id: "psycho", name: "Psychologie", color: "#A97CF8", order: 3 }
];
export const PALETTE = ["#EF6461", "#4F9DF7", "#3FC98B", "#A97CF8", "#E99A36", "#F4C542", "#2EC4C4", "#F06EAA", "#9AA3B2"];
const FALLBACK = { id: "", name: "Sans catégorie", color: "#9AA3B2" };

let seeded = false;
// Crée les 4 catégories de base au premier lancement (sans jamais écraser l'existant).
export async function ensureCategories() {
  if (seeded) return;
  const have = new Set((await db.getAll("categories")).map(c => c.id));
  for (const c of CORE) if (!have.has(c.id)) await db.put("categories", { ...c, core: true });
  seeded = true;
}

export async function loadCategories() {
  await ensureCategories();
  const cats = await db.getAll("categories");
  return cats.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
}
export const catOf = (cats, id) => cats.find(c => c.id === id) || FALLBACK;

// ---------- Tâches ----------
export const sortTasks = (list) => list.sort((a, b) =>
  (a.done - b.done) || (a.date || "").localeCompare(b.date || "") || (a.time || "99").localeCompare(b.time || "99") || a.title.localeCompare(b.title));

// Moment de la tâche (en millisecondes), ou null si pas d'heure.
export function taskAt(t) {
  if (!t.date || !t.time) return null;
  const [y, m, d] = t.date.split("-").map(Number);
  const [h, min] = t.time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
}

// ---------- Récurrence ----------
export const REPEATS = [
  { value: "", label: "Jamais" },
  { value: "day", label: "Chaque jour" },
  { value: "week", label: "Chaque semaine" },
  { value: "month", label: "Chaque mois" },
  { value: "days", label: "Jours choisis" }
];
const WD = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
export function repeatLabel(t) {
  const d = parseDay(t.date);
  switch (t.repeat) {
    case "day": return "Chaque jour";
    case "week": return `Chaque ${WD[d.getDay()]}`;
    case "month": return `Le ${d.getDate()} de chaque mois`;
    case "days": return (t.repeatDays || []).length === 7 ? "Chaque jour" : (t.repeatDays || []).map(i => ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"][i]).join(", ");
    default: return "";
  }
}

// La tâche a-t-elle lieu ce jour-là ? (clé "AAAA-MM-JJ")
export function occursOn(t, k) {
  if (!t.repeat) return t.date === k;
  if (!t.date || k < t.date) return false;
  const d = parseDay(k), s = parseDay(t.date);
  switch (t.repeat) {
    case "day": return true;
    case "week": return d.getDay() === s.getDay();
    case "month": {
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(s.getDate(), last);
    }
    case "days": return (t.repeatDays || []).includes(weekday(d));
    default: return false;
  }
}

// Une occurrence = la tâche pour un jour précis (cochée ou non ce jour-là).
export const occurrence = (t, k) => t.repeat
  ? { ...t, date: k, done: !!(t.doneDates || {})[k], occ: k }
  : { ...t, occ: k };

export const tasksOn = (tasks, k) => tasks.filter(t => occursOn(t, k)).map(t => occurrence(t, k));

// Prochaine occurrence à partir du jour k (inclus), sur 400 jours max.
export function nextOccurrence(t, k) {
  if (!t.repeat) return t.date >= k ? occurrence(t, t.date) : null;
  let d = parseDay(k < t.date ? t.date : k);
  for (let i = 0; i < 400; i++, d = addDays(d, 1)) {
    const key = dayKey(d);
    if (occursOn(t, key) && !(t.doneDates || {})[key]) return occurrence(t, key);
  }
  return null;
}

// Coche / décoche une tâche (pour un jour précis si elle se répète).
export async function toggleTask(id, k) {
  const t = await db.get("tasks", id);
  if (!t) return;
  let done;
  if (t.repeat) {
    const dd = { ...(t.doneDates || {}) };
    done = !dd[k];
    if (done) dd[k] = true; else delete dd[k];
    t.doneDates = dd;
  } else {
    t.done = done = !t.done;
    t.doneAt = done ? new Date().toISOString() : null;
  }
  await db.put("tasks", t);
  return { ...t, done };
}

// ---------- Objectifs ----------
// Avancement d'un objectif entre 0 et 1 : part des sous-objectifs cochés.
export function objProgress(o) {
  const subs = o.subs || [];
  if (!subs.length) return o.done ? 1 : 0;
  return subs.filter(s => s.done).length / subs.length;
}
// Avancement d'une catégorie : moyenne de ses objectifs.
export function catProgress(objectives, catId) {
  const list = objectives.filter(o => o.catId === catId);
  if (!list.length) return { value: 0, count: 0, done: 0 };
  const value = list.reduce((s, o) => s + objProgress(o), 0) / list.length;
  return { value, count: list.length, done: list.filter(o => objProgress(o) >= 1).length };
}

// ---------- Apprentissage ----------
export const LEARN_KINDS = {
  note: { label: "Retenu", one: "note", front: "Ce que j'ai retenu", back: "Explication / traduction" },
  fiche: { label: "Fiches", one: "fiche", front: "Titre de la leçon", back: "Contenu de la fiche" },
  question: { label: "Questions", one: "question", front: "Question", back: "Réponse" }
};

// Choisit les cartes d'un exercice : d'abord celles à revoir, puis au hasard.
export function pickQuiz(items, n = 10) {
  const score = (it) => (it.known || 0) - (it.missed || 0) * 2 + Math.random() * 2;
  return [...items].sort((a, b) => score(a) - score(b)).slice(0, n);
}

// Petit nombre stable à partir d'un texte (même résultat toute la journée).
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function dailyPick(list, salt = "") {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a.id.localeCompare(b.id));
  return sorted[hash(dayKey() + salt) % sorted.length];
}

// ---------- Mot encourageant du jour ----------
export const QUOTES = [
  "Chaque petite action d'aujourd'hui construit l'homme de demain.",
  "La discipline, c'est choisir ce que tu veux le plus plutôt que ce que tu veux maintenant.",
  "Tu n'as pas besoin d'être parfait, juste d'être régulier.",
  "Un pas par jour, c'est 365 pas par an.",
  "Le plus dur, c'est de commencer. Alors commence.",
  "Ce que tu fais chaque jour compte plus que ce que tu fais de temps en temps.",
  "Fais aujourd'hui ce que les autres ne veulent pas faire, demain tu vivras comme les autres ne peuvent pas.",
  "La motivation te fait démarrer, l'habitude te fait continuer.",
  "Tu es plus fort que tes excuses.",
  "Les résultats viennent à ceux qui ne lâchent pas.",
  "Petit à petit, l'oiseau fait son nid.",
  "Concentre-toi sur le progrès, pas sur la perfection.",
  "Ton futur toi te remerciera pour ce que tu fais aujourd'hui.",
  "Le succès, c'est la somme de petits efforts répétés jour après jour.",
  "Ne compte pas les jours, fais que les jours comptent.",
  "Chaque expert a d'abord été un débutant.",
  "La seule mauvaise séance, c'est celle que tu n'as pas faite.",
  "Investis en toi : c'est le placement le plus rentable.",
  "Tu n'échoues pas tant que tu n'abandonnes pas.",
  "Aujourd'hui est une nouvelle chance de devenir meilleur.",
  "Le confort est l'ennemi du progrès.",
  "Sois fier de chaque petite victoire.",
  "La constance bat le talent quand le talent n'est pas constant.",
  "Ce qui se mesure s'améliore.",
  "Un esprit qui apprend chaque jour ne vieillit jamais.",
  "Agis comme la personne que tu veux devenir.",
  "Les grandes choses ne se font jamais dans la zone de confort.",
  "Le meilleur moment pour commencer, c'était hier. Le deuxième, c'est maintenant.",
  "Ta seule limite, c'est toi.",
  "Gagne la matinée, tu gagnes la journée.",
  "Personne ne le fera à ta place. Et c'est une bonne nouvelle.",
  "La douleur d'aujourd'hui, c'est la force de demain."
];
export const dailyQuote = () => QUOTES[hash(dayKey()) % QUOTES.length];
