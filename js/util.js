// Petites fonctions utilitaires partagées.
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

export function todayLabel(d = new Date()) {
  return cap(d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
}

export function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return "Bonne nuit";
  if (h < 18) return "Bonjour";
  return "Bonsoir";
}

// ---------- Dates (toujours en heure locale) ----------
const pad = n => String(n).padStart(2, "0");
// Clé de jour "AAAA-MM-JJ" en heure locale.
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// Jour de la semaine, lundi = 0 … dimanche = 6.
export const weekday = (d) => (d.getDay() + 6) % 7;
export const startOfWeek = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -weekday(x)); };
export const weekKey = (d = new Date()) => dayKey(startOfWeek(d));
export const daysBetween = (a, b) => Math.round((parseDay(dayKey(b)) - parseDay(dayKey(a))) / 86400000);

export const WEEKDAYS_SHORT = ["L", "M", "M", "J", "V", "S", "D"];
export const WEEKDAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

export function shortDate(d) {
  if (typeof d === "string") d = d.length === 10 ? parseDay(d) : new Date(d);
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
export function longDate(d) {
  if (typeof d === "string") d = d.length === 10 ? parseDay(d) : new Date(d);
  return cap(d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
}
export function weekLabel(start) {
  const end = addDays(start, 6);
  return `Semaine du ${shortDate(start)} au ${shortDate(end)}`;
}

export function formatMinutes(min) {
  min = Math.round(min);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${pad(m)}` : `${h} h`;
}

export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
export const plural = (n, one, many = one + "s") => `${n} ${n > 1 ? many : one}`;
