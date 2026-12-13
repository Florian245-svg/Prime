// PRIME — logique métier. Tous les chiffres sont calculés à partir des données réelles.
import * as db from "./db.js";
import { dayKey, parseDay, addDays, weekday, startOfWeek, pct } from "./util.js";

export const CATEGORIES = ["Physique", "Business", "Discipline", "Intelligence", "Social", "Apparence", "Bien-être"];
export const CATEGORY_COLORS = {
  "Physique": "#E99A36", "Business": "#6FA8DC", "Discipline": "#E07A5F", "Intelligence": "#A78BFA",
  "Social": "#73C69A", "Apparence": "#F2C14E", "Bien-être": "#5EC4C4"
};
export const catColor = c => CATEGORY_COLORS[c] || "#9299A6";

export const GOAL_LEVELS = [
  { value: "annuel", label: "Annuel" },
  { value: "mensuel", label: "Mensuel" },
  { value: "hebdo", label: "Hebdomadaire" }
];
export const PRIORITIES = [
  { value: "haute", label: "Haute" },
  { value: "moyenne", label: "Moyenne" },
  { value: "basse", label: "Basse" }
];
export const PRIORITY_RANK = { haute: 0, moyenne: 1, basse: 2 };
export const GOAL_STATUS = [
  { value: "en-cours", label: "En cours" },
  { value: "en-pause", label: "En pause" },
  { value: "termine", label: "Terminé" }
];
export const MOODS = [
  { value: 1, emoji: "😞", label: "Difficile" },
  { value: 2, emoji: "😕", label: "Moyen" },
  { value: 3, emoji: "😐", label: "Neutre" },
  { value: 4, emoji: "🙂", label: "Bien" },
  { value: 5, emoji: "😄", label: "Excellent" }
];
export const BOOK_STATUS = [
  { value: "a-lire", label: "À lire" },
  { value: "en-cours", label: "En cours" },
  { value: "termine", label: "Terminé" }
];

// Charge toutes les données nécessaires en une fois (volumes personnels : petits).
export async function loadAll() {
  const [habits, habitLogs, goals, focusSessions, journal, vocab, notes, books, reviews] = await Promise.all(
    ["habits", "habitLogs", "goals", "focusSessions", "journal", "vocab", "notes", "books", "reviews"].map(s => db.getAll(s)));
  const logSet = new Set(habitLogs.map(l => l.id));
  return { habits, habitLogs, logSet, goals, focusSessions, journal, vocab, notes, books, reviews };
}

// ---------- Habitudes ----------
export const logId = (habitId, day) => `${habitId}_${day}`;
const createdDay = h => (h.createdAt ? dayKey(new Date(h.createdAt)) : "0000-00-00");

// Une habitude est-elle prévue ce jour-là ?
export function isDue(h, date) {
  const k = dayKey(date);
  if (k < createdDay(h)) return false;
  const days = Array.isArray(h.days) && h.days.length ? h.days : [0, 1, 2, 3, 4, 5, 6];
  return days.includes(weekday(date));
}

export const isDone = (logSet, habitId, date) => logSet.has(logId(habitId, dayKey(date)));

export async function toggleHabit(habitId, date = new Date()) {
  const id = logId(habitId, dayKey(date));
  const existing = await db.get("habitLogs", id);
  if (existing) { await db.remove("habitLogs", id); return false; }
  // L'identifiant unique (habitude + jour) garantit une seule validation par jour.
  await db.put("habitLogs", { id, habitId, date: dayKey(date) });
  return true;
}

export async function deleteHabit(habitId) {
  const logs = (await db.getAll("habitLogs")).filter(l => l.habitId === habitId);
  for (const l of logs) await db.remove("habitLogs", l.id);
  await db.remove("habits", habitId);
}

// Prévu / fait sur une période [from, to] (dates incluses).
export function rangeStats(habits, logSet, from, to, filter = () => true) {
  let due = 0, done = 0;
  const end = dayKey(to);
  for (let d = new Date(from); dayKey(d) <= end; d = addDays(d, 1)) {
    for (const h of habits) {
      if (!filter(h) || !isDue(h, d)) continue;
      due++;
      if (isDone(logSet, h.id, d)) done++;
    }
  }
  return { due, done, rate: pct(done, due) };
}

export const dayStats = (habits, logSet, date = new Date()) => rangeStats(habits, logSet, date, date);

// Série en cours : jours prévus consécutifs validés (aujourd'hui non validé ne casse pas la série).
export function streak(h, logSet, today = new Date()) {
  let s = 0;
  let d = new Date(today);
  if (isDue(h, d) && !isDone(logSet, h.id, d)) d = addDays(d, -1);
  for (let i = 0; i < 3650; i++, d = addDays(d, -1)) {
    if (dayKey(d) < createdDay(h)) break;
    if (!isDue(h, d)) continue;
    if (isDone(logSet, h.id, d)) s++; else break;
  }
  return s;
}

export function bestStreak(h, habitLogs) {
  const days = habitLogs.filter(l => l.habitId === h.id).map(l => l.date).sort();
  if (!days.length) return 0;
  const set = new Set(days);
  let best = 0;
  for (const k of days) {
    // début de série : le jour prévu précédent n'est pas validé
    let prev = addDays(parseDay(k), -1);
    while (!isDue(h, prev) && dayKey(prev) >= createdDay(h)) prev = addDays(prev, -1);
    if (set.has(dayKey(prev))) continue;
    let n = 0, d = parseDay(k);
    for (let i = 0; i < 3650; i++, d = addDays(d, 1)) {
      if (!isDue(h, d)) continue;
      if (set.has(dayKey(d))) n++; else break;
    }
    best = Math.max(best, n);
  }
  return best;
}

export const totalDone = (h, habitLogs) => habitLogs.filter(l => l.habitId === h.id).length;

export function frequencyLabel(h) {
  const days = Array.isArray(h.days) && h.days.length ? h.days : [0, 1, 2, 3, 4, 5, 6];
  if (days.length === 7) return "Tous les jours";
  if (days.length === 5 && [0, 1, 2, 3, 4].every(d => days.includes(d))) return "En semaine";
  if (days.length === 2 && days.includes(5) && days.includes(6)) return "Le week-end";
  const names = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  return days.slice().sort().map(d => names[d]).join(", ");
}

// ---------- Objectifs ----------
export function goalProgress(g) {
  if (g.status === "termine") return 100;
  const steps = g.steps || [];
  if (steps.length) return pct(steps.filter(s => s.done).length, steps.length);
  return Math.max(0, Math.min(100, Number(g.progress) || 0));
}

// Enregistre un objectif en gardant l'historique de progression (un point par jour).
export async function saveGoal(goal) {
  const g = { ...goal, steps: goal.steps || [] };
  const p = goalProgress(g);
  const history = (g.history || []).filter(x => x.date !== dayKey());
  const last = history[history.length - 1];
  if (!last || last.progress !== p) history.push({ date: dayKey(), progress: p });
  g.history = history;
  if (g.status === "termine" && !g.completedAt) g.completedAt = new Date().toISOString();
  if (g.status !== "termine") g.completedAt = null;
  return db.put("goals", g);
}

// Progression d'un objectif à une date donnée (d'après son historique).
export function progressAt(g, day) {
  let p = 0;
  for (const h of g.history || []) if (h.date <= day) p = h.progress;
  return p;
}

export const activeGoals = goals => goals.filter(g => g.status !== "termine");

export function sortGoals(goals) {
  return goals.slice().sort((a, b) =>
    (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) ||
    (a.deadline || "9999").localeCompare(b.deadline || "9999") ||
    (b.createdAt || "").localeCompare(a.createdAt || ""));
}

// Prochaines tâches = étapes non terminées des objectifs en cours.
export function nextTasks(goals, limit = 4) {
  const out = [];
  for (const g of sortGoals(goals.filter(g => g.status === "en-cours"))) {
    const s = (g.steps || []).find(s => !s.done);
    if (s) out.push({ goal: g, step: s });
  }
  return out.slice(0, limit);
}

// ---------- Focus ----------
export const focusMinutes = (sessions, from = null, to = null) => sessions
  .filter(s => (!from || s.startedAt >= from.toISOString()) && (!to || s.startedAt < to.toISOString()))
  .reduce((t, s) => t + (s.durationSec || 0) / 60, 0);

// ---------- Semaine ----------
export function weekRange(start) {
  const s = startOfWeek(start);
  return { start: s, end: addDays(s, 6), next: addDays(s, 7) };
}

// Bilan d'une semaine, calculé uniquement à partir des données.
export function weekReview(all, weekStartDate) {
  const { start, end, next } = weekRange(weekStartDate);
  const today = new Date();
  const until = dayKey(end) > dayKey(today) ? today : end;
  const hs = rangeStats(all.habits, all.logSet, start, until);
  const s0 = dayKey(start), e0 = dayKey(end);

  // Habitudes : taux par habitude sur la semaine
  const perHabit = all.habits.map(h => ({ h, ...rangeStats([h], all.logSet, start, until) })).filter(x => x.due > 0);

  // Objectifs ayant progressé pendant la semaine
  const goalsProgressed = all.goals.map(g => {
    const before = progressAt(g, dayKey(addDays(start, -1)));
    const after = progressAt(g, e0);
    return { g, before, after };
  }).filter(x => x.after > x.before);
  const goalsCompleted = all.goals.filter(g => g.completedAt && dayKey(new Date(g.completedAt)) >= s0 && dayKey(new Date(g.completedAt)) <= e0);

  const focus = focusMinutes(all.focusSessions, start, next);
  const focusCount = all.focusSessions.filter(s => s.startedAt >= start.toISOString() && s.startedAt < next.toISOString()).length;
  const journal = all.journal.filter(j => j.date >= s0 && j.date <= e0).sort((a, b) => a.date.localeCompare(b.date));

  // Semaine précédente, pour comparer
  const pStart = addDays(start, -7), pEnd = addDays(start, -1);
  const prevHabits = rangeStats(all.habits, all.logSet, pStart, pEnd);
  const prevFocus = focusMinutes(all.focusSessions, pStart, start);

  // Points positifs et axes d'amélioration : règles simples sur les vrais chiffres
  const positives = [], improve = [];
  if (hs.due) {
    if (hs.rate >= 80) positives.push(`Excellente régularité : ${hs.rate} % de tes habitudes accomplies.`);
    else if (hs.rate < 50) improve.push(`Régularité de ${hs.rate} % : vise moins d'habitudes, mais tenues chaque jour.`);
    if (prevHabits.due && hs.rate > prevHabits.rate) positives.push(`Régularité en hausse (+${hs.rate - prevHabits.rate} points par rapport à la semaine précédente).`);
    if (prevHabits.due && hs.rate < prevHabits.rate) improve.push(`Régularité en baisse (${hs.rate - prevHabits.rate} points par rapport à la semaine précédente).`);
    const perfect = perHabit.filter(x => x.done === x.due);
    if (perfect.length) positives.push(`100 % tenu : ${perfect.map(x => x.h.name).join(", ")}.`);
    const weak = perHabit.filter(x => x.rate < 50).sort((a, b) => a.rate - b.rate)[0];
    if (weak) improve.push(`« ${weak.h.name} » n'a été tenue que ${weak.done} fois sur ${weak.due}.`);
  }
  if (goalsCompleted.length) positives.push(`${goalsCompleted.length} objectif${goalsCompleted.length > 1 ? "s" : ""} terminé${goalsCompleted.length > 1 ? "s" : ""}.`);
  else if (goalsProgressed.length) positives.push(`${goalsProgressed.length} objectif${goalsProgressed.length > 1 ? "s ont" : " a"} progressé.`);
  else if (activeGoals(all.goals).length) improve.push("Aucun objectif n'a progressé : choisis une étape à avancer cette semaine.");
  if (focus >= 1 && focus > prevFocus) positives.push(`Plus de temps en Focus que la semaine précédente.`);
  else if (prevFocus >= 1 && focus < prevFocus) improve.push(`Moins de temps en Focus que la semaine précédente.`);
  if (journal.length >= 3) positives.push(`${journal.length} entrées dans ton journal.`);

  return { start, end, habits: hs, perHabit, goalsProgressed, goalsCompleted, focus, focusCount, journal, positives, improve, prevHabits, prevFocus };
}

// ---------- Niveau et expérience (symbolique, personnel) ----------
export function experience(all) {
  const stepsDone = all.goals.reduce((t, g) => t + (g.steps || []).filter(s => s.done).length, 0);
  const goalsDone = all.goals.filter(g => g.status === "termine").length;
  const focusMin = focusMinutes(all.focusSessions);
  const vocabLearned = all.vocab.filter(v => v.learned).length;
  const booksDone = all.books.filter(b => b.status === "termine").length;
  const xp = Math.round(all.habitLogs.length * 10 + stepsDone * 15 + goalsDone * 100 + focusMin + all.journal.length * 10 +
    vocabLearned * 5 + all.notes.length * 5 + booksDone * 50);
  // Niveau n atteint à 50 × n × (n − 1) XP : 0, 100, 300, 600, 1000…
  let level = 1;
  while (xp >= 50 * (level + 1) * level) level++;
  const cur = 50 * level * (level - 1), nxt = 50 * (level + 1) * level;
  return { xp, level, into: xp - cur, needed: nxt - cur, progress: pct(xp - cur, nxt - cur) };
}
