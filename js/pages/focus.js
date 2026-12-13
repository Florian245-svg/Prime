// Mode Focus : minuteur de concentration.
// Le minuteur se base sur des horodatages enregistrés : il reste juste même si
// l'iPhone se verrouille ou si l'app est fermée puis rouverte.
import * as db from "../db.js";
import { icon } from "../icons.js";
import { esc, formatMinutes, startOfWeek, shortDate, plural } from "../util.js";
import { focusMinutes, nextTasks } from "../data.js";
import { toast, confirmDialog } from "../ui.js";
import { head, back, onActions } from "./common.js";

const PRESETS = [15, 25, 45, 60];
let chosen = 25;
let timer = null;

const elapsedMs = (a, now = Date.now()) => Math.max(0, (a.pausedAt ?? now) - a.startedAt - (a.pausedMs || 0));
const remainingMs = (a, now = Date.now()) => Math.max(0, a.minutes * 60000 - elapsedMs(a, now));
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

async function saveSession(a, completed) {
  const dur = completed ? a.minutes * 60 : Math.round(elapsedMs(a) / 1000);
  await db.put("focusSessions", {
    task: a.task, plannedMin: a.minutes, durationSec: dur, completed,
    startedAt: new Date(a.startedAt).toISOString(), endedAt: new Date().toISOString()
  });
  await db.setSetting("focusActive", null);
}

// Termine automatiquement une session arrivée à son terme (appelé à chaque affichage).
export async function finalizeFocusIfDone() {
  const a = await db.getSetting("focusActive");
  if (a && !a.pausedAt && remainingMs(a) <= 0) {
    await saveSession(a, true);
    toast(`Session terminée : ${formatMinutes(a.minutes)} de focus 🎯`, "success");
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate([120, 60, 120]);
    return true;
  }
  return false;
}

export const focusBanner = (a) => `<a class="card focus-live" href="#/focus">
  <span class="ico">${icon("timer")}</span>
  <div><b>${a.pausedAt ? "Focus en pause" : "Focus en cours"}</b><small>${esc(a.task || "Session")} · ${mmss(remainingMs(a))} restantes</small></div>
  <span class="chev">${icon("chevronRight")}</span></a>`;

export const focusView = {
  title: "Focus",
  tab: "accueil",
  async render() {
    await finalizeFocusIfDone();
    const [a, sessions, goals] = await Promise.all([db.getSetting("focusActive"), db.getAll("focusSessions"), db.getAll("goals")]);
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const today = focusMinutes(sessions, todayStart);
    const week = focusMinutes(sessions, startOfWeek());
    const total = focusMinutes(sessions);
    const recent = sessions.slice().sort((x, y) => y.startedAt.localeCompare(x.startedAt)).slice(0, 8);

    if (a) {
      const p = 100 - (remainingMs(a) / (a.minutes * 60000)) * 100;
      const size = 240, stroke = 10, r = (size - stroke) / 2, c = 2 * Math.PI * r;
      return `${back("#/accueil", "Accueil")}
        ${head("Mode Focus", a.task || "Session de concentration", `${formatMinutes(a.minutes)} · ${a.pausedAt ? "en pause" : "en cours"}`)}
        <div class="focus-timer" style="--size:${size}px">
          <svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
            <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--card)" stroke-width="${stroke}"/>
            <circle id="focus-arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${stroke}" stroke-linecap="round"
              stroke-dasharray="${(c * p) / 100} ${c}" data-c="${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
          </svg>
          <div class="focus-time"><b id="focus-remaining" role="timer" aria-live="off">${mmss(remainingMs(a))}</b><small id="focus-elapsed">${mmss(elapsedMs(a))} écoulées</small></div>
        </div>
        <div class="focus-actions">
          ${a.pausedAt
            ? `<button type="button" class="btn primary" data-act="resume">${icon("play")}Reprendre</button>`
            : `<button type="button" class="btn ghost" data-act="pause">${icon("pause")}Pause</button>`}
          <button type="button" class="btn ghost" data-act="stop">${icon("stop")}Arrêter</button>
        </div>
        <p class="hint center">Tu peux verrouiller ton téléphone : le temps continue d'être compté.</p>`;
    }

    const suggestions = [...new Set([...nextTasks(goals, 6).map(t => t.step.title), ...recent.map(s => s.task).filter(Boolean)])];
    return `${back("#/accueil", "Accueil")}
      ${head("Mode Focus", "Concentration", "Une tâche, un temps, zéro distraction.")}
      <form class="card" data-form="focus">
        <div class="field">
          <label for="focus-task">Sur quoi tu te concentres ?</label>
          <input class="input" id="focus-task" name="task" list="focus-sugg" placeholder="Ex. : Réviser le vocabulaire anglais" autocomplete="off" maxlength="120">
          <datalist id="focus-sugg">${suggestions.map(s => `<option value="${esc(s)}">`).join("")}</datalist>
        </div>
        <div class="field">
          <label>Durée</label>
          <div class="presets">${PRESETS.map(m => `<button type="button" class="chip big${m === chosen ? " on" : ""}" data-act="preset" data-v="${m}" aria-pressed="${m === chosen}">${m} min</button>`).join("")}</div>
        </div>
        <button type="submit" class="btn primary block">${icon("play")}Lancer ${chosen} min</button>
      </form>

      <div class="grid-3">
        <div class="card soft stat"><b>${formatMinutes(today)}</b><small>Aujourd'hui</small></div>
        <div class="card soft stat"><b>${formatMinutes(week)}</b><small>Cette semaine</small></div>
        <div class="card soft stat"><b>${formatMinutes(total)}</b><small>Au total</small></div>
      </div>

      ${recent.length ? `<p class="section-title">Dernières sessions</p><div class="list">
        ${recent.map(s => `<div class="row"><span class="ico">${icon(s.completed ? "tick" : "timer")}</span>
          <div><b>${esc(s.task || "Session")}</b><small>${shortDate(s.startedAt)} · ${formatMinutes(s.durationSec / 60)}${s.completed ? "" : ` sur ${s.plannedMin} min`}</small></div></div>`).join("")}
      </div>` : `<p class="hint center">Aucune session pour l'instant. Lance ta première !</p>`}`;
  },
  mount(root, rerender) {
    clearInterval(timer);
    onActions(root, {
      preset: (el) => { chosen = Number(el.dataset.v); rerender(); },
      pause: async () => { const a = await db.getSetting("focusActive"); if (a && !a.pausedAt) await db.setSetting("focusActive", { ...a, pausedAt: Date.now() }); },
      resume: async () => {
        const a = await db.getSetting("focusActive");
        if (a?.pausedAt) await db.setSetting("focusActive", { ...a, pausedMs: (a.pausedMs || 0) + (Date.now() - a.pausedAt), pausedAt: null });
      },
      stop: async () => {
        const a = await db.getSetting("focusActive");
        if (!a) return;
        const min = Math.floor(elapsedMs(a) / 60000);
        const ok = await confirmDialog({
          title: "Arrêter la session ?",
          html: min >= 1 ? `<p>${formatMinutes(min)} de concentration seront enregistrées.</p>` : "<p>Moins d'une minute écoulée : la session ne sera pas enregistrée.</p>",
          confirmLabel: "Arrêter"
        });
        if (!ok) return;
        if (min >= 1) { await saveSession(a, false); toast("Session enregistrée.", "success"); }
        else { await db.setSetting("focusActive", null); }
      }
    });
    root.querySelector('[data-form="focus"]')?.addEventListener("submit", async e => {
      e.preventDefault();
      const task = e.target.elements.task.value.trim();
      await db.setSetting("focusActive", { task, minutes: chosen, startedAt: Date.now(), pausedAt: null, pausedMs: 0 });
    });
    // Mise à jour de l'affichage chaque seconde (sans recharger la page).
    const remEl = root.querySelector("#focus-remaining");
    if (remEl) {
      timer = setInterval(async () => {
        if (!document.body.contains(remEl)) return clearInterval(timer);
        const a = await db.getSetting("focusActive");
        if (!a) return clearInterval(timer);
        remEl.textContent = mmss(remainingMs(a));
        root.querySelector("#focus-elapsed").textContent = `${mmss(elapsedMs(a))} écoulées`;
        const arc = root.querySelector("#focus-arc"), c = Number(arc.dataset.c);
        arc.setAttribute("stroke-dasharray", `${c * (1 - remainingMs(a) / (a.minutes * 60000))} ${c}`);
        document.title = `${mmss(remainingMs(a))} · PRIME`;
        if (!a.pausedAt && remainingMs(a) <= 0) { clearInterval(timer); await finalizeFocusIfDone(); }
      }, 1000);
    }
  },
  unmount() { clearInterval(timer); }
};
