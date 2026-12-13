// Pages de PRIME. Étape 1 : structure et design.
// Aucune donnée inventée : tant qu'un module n'existe pas, on affiche un état vide honnête.
import { icon } from "./icons.js";
import { esc, todayLabel, greeting } from "./util.js";
import { backupStatus, sauvegardeView } from "./backup.js";

const soon = '<span class="tag">Bientôt</span>';

const head = (eyebrow, title, sub = "") => `
  <header class="page-head">
    <p class="eyebrow">${esc(eyebrow)}</p>
    <h1>${esc(title)}</h1>
    ${sub ? `<p>${esc(sub)}</p>` : ""}
  </header>`;

const empty = (ic, title, text) => `
  <div class="card soft empty">
    <div class="ico">${icon(ic)}</div>
    <h3>${esc(title)}</h3>
    <p>${esc(text)}</p>
  </div>`;

const row = (ic, title, sub, right = soon) => `
  <div class="row">
    <span class="ico">${icon(ic)}</span>
    <div><b>${esc(title)}</b><small>${esc(sub)}</small></div>
    ${right}
  </div>`;

export const views = {
  accueil: {
    title: "Accueil",
    render: () => `
      <div class="brand">
        <img src="icon-192.png" alt="" width="34" height="34">
        <div><b>PRIME</b><small>BECOME YOUR BEST SELF.</small></div>
      </div>
      ${head(todayLabel(), `${greeting()} 👋`, "Voici ta journée.")}
      <div class="card">
        <h2><span class="ico">${icon("flame")}</span>Progression du jour</h2>
        <p>Ta progression sera calculée à partir de tes habitudes validées aujourd'hui.</p>
      </div>
      <div class="grid-2">
        <div class="card soft"><h2><span class="ico">${icon("check")}</span>Habitudes</h2><p>Aucune habitude pour l'instant.</p></div>
        <div class="card soft"><h2><span class="ico">${icon("target")}</span>Objectifs</h2><p>Aucun objectif prioritaire.</p></div>
      </div>
      <p class="section-title">Raccourcis</p>
      <div class="list">
        ${row("timer", "Mode Focus", "Sessions de concentration 15 à 60 min")}
        ${row("chart", "Résumé de la semaine", "Calculé à partir de tes vraies données")}
      </div>`
  },

  objectifs: {
    title: "Objectifs",
    render: () => `
      ${head("Vision", "Objectifs", "Annuels, mensuels et hebdomadaires.")}
      ${empty("target", "Aucun objectif", "Tu pourras bientôt créer tes objectifs, les découper en étapes et suivre leur progression.")}`
  },

  habitudes: {
    title: "Habitudes",
    render: () => `
      ${head("Discipline", "Habitudes", "Ce que tu fais chaque jour te construit.")}
      ${empty("check", "Aucune habitude", "Tu pourras bientôt ajouter tes habitudes, les valider chaque jour et suivre ta régularité.")}`
  },

  knowledge: {
    title: "Knowledge",
    render: () => `
      ${head("Knowledge Hub", "Knowledge", "Ton espace pour apprendre et retenir.")}
      <div class="list">
        ${row("globe", "Anglais", "Vocabulaire, traductions, exemples")}
        ${row("brain", "Psychologie", "Notes organisées par thème")}
        ${row("bulb", "Culture & économie", "Concepts et définitions")}
        ${row("library", "Lecture", "À lire, en cours, terminés")}
      </div>`
  },

  profil: {
    title: "Profil",
    async render() {
      const st = await backupStatus();
      const sub = st.due
        ? (st.days === null ? "Aucune sauvegarde pour l'instant" : `Dernière sauvegarde il y a ${st.days} jours`)
        : (st.last ? "À jour" : "Export et import de toutes tes données");
      return `
      ${head("Profil", "Ta progression", "Statistiques, journal et sauvegardes.")}
      <div class="list">
        ${row("chart", "Statistiques", "Progression par catégorie et régularité")}
        ${row("calendar", "Bilan hebdomadaire", "Généré à partir de tes données réelles")}
        ${row("pen", "Journal", "Fierté, améliorations, état d'esprit")}
        ${row("timer", "Temps de Focus", "Total de tes sessions de concentration")}
        <a class="row link${st.due ? " due" : ""}" href="#/sauvegarde">
          <span class="ico">${icon("save")}</span>
          <div><b>Sauvegarde et restauration</b><small>${esc(sub)}</small></div>
          ${st.due ? '<span class="dot" aria-label="Sauvegarde conseillée"></span>' : ""}
          <span class="chev">${icon("chevronRight")}</span>
        </a>
      </div>`;
    }
  },

  sauvegarde: sauvegardeView
};
