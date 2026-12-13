// Profil : progression globale et accès aux espaces personnels.
import * as db from "../db.js";
import { icon } from "../icons.js";
import { esc, formatMinutes, plural } from "../util.js";
import { loadAll, experience, focusMinutes } from "../data.js";
import { formSheet, toast } from "../ui.js";
import { head, onActions } from "./common.js";
import { levelCard } from "./stats.js";
import { backupStatus } from "./backup.js";

export const profileView = {
  title: "Profil",
  async render() {
    const [all, st, name] = await Promise.all([loadAll(), backupStatus(), db.getSetting("name", "")]);
    const xp = experience(all);
    const goalsDone = all.goals.filter(g => g.status === "termine").length;
    const backupSub = st.due
      ? (st.days === null ? "Aucune sauvegarde pour l'instant" : `Dernière sauvegarde il y a ${st.days} jours`)
      : (st.last ? "À jour" : "Export et import de toutes tes données");
    const row = (href, ic, t, sub, extra = "") => `<a class="row link${extra ? " due" : ""}" href="${href}">
      <span class="ico">${icon(ic)}</span><div><b>${t}</b><small>${esc(sub)}</small></div>${extra}<span class="chev">${icon("chevronRight")}</span></a>`;
    return `${head("Profil", name || "Ta progression", "BECOME YOUR BEST SELF.",
        `<button type="button" class="btn-add ghost" data-act="settings" aria-label="Paramètres">${icon("settings")}</button>`)}
      ${levelCard(xp)}
      <div class="grid-3">
        <div class="card soft stat"><b>${all.habitLogs.length}</b><small>Validations</small></div>
        <div class="card soft stat"><b>${formatMinutes(focusMinutes(all.focusSessions))}</b><small>Focus</small></div>
        <div class="card soft stat"><b>${goalsDone}</b><small>Objectifs atteints</small></div>
      </div>
      <p class="section-title">Mon espace</p>
      <div class="list">
        ${row("#/stats", "chart", "Statistiques", "Progression par catégorie, évolution, régularité")}
        ${row("#/bilan", "calendar", "Bilan hebdomadaire", "Généré à partir de tes données réelles")}
        ${row("#/bilans", "library", "Historique des bilans", "Tes semaines passées")}
        ${row("#/journal", "pen", "Journal", all.journal.length ? plural(all.journal.length, "entrée") : "Fierté, améliorations, état d'esprit")}
        ${row("#/focus", "timer", "Mode Focus", all.focusSessions.length ? `${plural(all.focusSessions.length, "session")} · ${formatMinutes(focusMinutes(all.focusSessions))}` : "Sessions de concentration")}
        ${row("#/sauvegarde", "save", "Sauvegarde et restauration", backupSub, st.due ? '<span class="dot" aria-label="Sauvegarde conseillée"></span>' : "")}
      </div>
      <p class="hint center">PRIME v1.0 · tes données restent sur cet appareil.</p>`;
  },
  mount(root) {
    onActions(root, {
      settings: async () => {
        const name = await db.getSetting("name", "");
        const v = await formSheet({ title: "Paramètres", fields: [{ name: "name", label: "Ton prénom (pour l'accueil)", placeholder: "Ex. : Florian" }], values: { name } });
        if (!v || v === "delete") return;
        await db.setSetting("name", v.name);
        toast("Paramètres enregistrés.", "success");
      }
    });
  }
};
