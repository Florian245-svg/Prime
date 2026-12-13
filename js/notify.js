// PRIME — rappels des tâches.
// 1. Dans l'app ouverte : alerte à l'écran + son à l'heure de la tâche.
// 2. App fermée : notification push envoyée par le petit serveur PRIME (Cloudflare).
import * as db from "./db.js";
import { esc } from "./util.js";
import { taskAt, loadCategories, catOf, occursOn, occurrence } from "./data.js";
import { dayKey, addDays } from "./util.js";

// Adresse du serveur de notifications (remplie une fois le serveur en ligne).
export const DEFAULT_SERVER = "https://prime-push.floriannicol-31.workers.dev";

export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function serverUrl() {
  return ((await db.getSetting("pushServer", "")) || DEFAULT_SERVER).replace(/\/+$/, "");
}

async function deviceId() {
  let id = await db.getSetting("deviceId", "");
  if (!id) { id = db.uid(); await db.setSetting("deviceId", id); }
  return id;
}

const b64ToBytes = (b64) => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};

async function call(path, body) {
  const base = await serverUrl();
  if (!base) throw new Error("Le serveur de notifications n'est pas encore configuré.");
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`Serveur : erreur ${res.status}`);
  return res.json();
}

// État actuel : "unsupported" | "install" | "noserver" | "denied" | "off" | "on"
export async function pushState() {
  if (!pushSupported()) return isStandalone() ? "unsupported" : "install";
  if (!(await serverUrl())) return "noserver";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && (await db.getSetting("pushOn", false)) ? "on" : "off";
}

// À appeler depuis un clic (obligatoire sur iPhone).
export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Notifications refusées. Autorise-les dans Réglages > Notifications > PRIME.");
  const reg = await navigator.serviceWorker.ready;
  const { key } = await call("/vapid");
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Si la clé du serveur a changé, on se réabonne.
    const cur = sub.options?.applicationServerKey;
    if (cur && btoa(String.fromCharCode(...new Uint8Array(cur))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== key) { await sub.unsubscribe(); sub = null; }
  }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  await call("/subscribe", { device: await deviceId(), subscription: sub.toJSON() });
  await db.setSetting("pushOn", true);
  await syncReminders();
}

export async function disablePush() {
  await db.setSetting("pushOn", false);
  try { await call("/schedule", { device: await deviceId(), reminders: [] }); } catch {}
}

export async function testPush() {
  await call("/test", { device: await deviceId() });
}

// Toutes les occurrences avec rappel entre maintenant et `days` jours (tâches répétées incluses).
export function upcomingReminders(tasks, days = 14, from = Date.now() - 60000) {
  const out = [];
  const max = Date.now() + days * 86400000;
  for (const t of tasks) {
    if (!t.remind || !t.time) continue;
    const keys = t.repeat ? Array.from({ length: days + 1 }, (_, i) => dayKey(addDays(new Date(), i))) : [t.date];
    for (const k of keys) {
      if (!occursOn(t, k)) continue;
      const o = occurrence(t, k);
      const at = taskAt(o);
      if (o.done || !at || at <= from || at >= max) continue;
      out.push({ o, at, key: t.repeat ? `${t.id}_${k}` : t.id });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// Envoie au serveur la liste des rappels à venir (remplace l'ancienne).
export async function syncReminders() {
  if (!(await db.getSetting("pushOn", false)) || !(await serverUrl())) return;
  const [tasks, cats] = await Promise.all([db.getAll("tasks"), loadCategories()]);
  const reminders = upcomingReminders(tasks, 60)
    .slice(0, 200)
    .map(({ o, at, key }) => ({ id: key, at, title: o.title, body: `${catOf(cats, o.catId).name} · ${o.time} — c'est l'heure !` }));
  await call("/schedule", { device: await deviceId(), reminders });
}

let syncTimer;
export function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncReminders().catch(e => console.warn("Rappels :", e.message)), 800);
}

// ---------- Alerte dans l'app ouverte ----------
let audio;
export function chime() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const t0 = audio.currentTime;
    [880, 1175, 1568].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.16 + 0.6);
      o.connect(g).connect(audio.destination);
      o.start(t0 + i * 0.16); o.stop(t0 + i * 0.16 + 0.65);
    });
  } catch {}
}
// Le son n'est autorisé qu'après un premier toucher sur l'écran.
document.addEventListener("pointerdown", () => { if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {} } }, { once: true });

function banner(task, cat) {
  const el = document.createElement("div");
  el.className = "alarm";
  el.setAttribute("role", "alert");
  el.innerHTML = `<i class="cat-dot" style="background:${esc(cat.color)}"></i><div><small>C'est l'heure · ${esc(task.time)}</small><b>${esc(task.title)}</b></div><button type="button" aria-label="Fermer">OK</button>`;
  el.querySelector("button").addEventListener("click", () => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); });
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => el.isConnected && el.querySelector("button").click(), 60000);
}

const ALERTED = "prime-alerted";
async function checkDue() {
  if (document.visibilityState !== "visible") return;
  const tasks = await db.getAll("tasks");
  const now = Date.now();
  let seen;
  try { seen = JSON.parse(localStorage.getItem(ALERTED) || "{}"); } catch { seen = {}; }
  const due = upcomingReminders(tasks, 1, now - 5 * 60000).filter(r => r.at <= now && seen[r.key] !== r.at);
  if (!due.length) return;
  const cats = await loadCategories();
  for (const r of due) { seen[r.key] = r.at; banner(r.o, catOf(cats, r.o.catId)); }
  chime();
  navigator.vibrate?.([200, 100, 200]);
  for (const k of Object.keys(seen)) if (seen[k] < now - 86400000) delete seen[k];
  localStorage.setItem(ALERTED, JSON.stringify(seen));
}

export function startReminders() {
  db.onChange(store => { if (store === "tasks") scheduleSync(); });
  setInterval(() => checkDue().catch(() => {}), 15000);
  checkDue().catch(() => {});
  scheduleSync();
}
