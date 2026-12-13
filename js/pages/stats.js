// Statistiques, bilan hebdomadaire et historique des bilans.
import * as db from "../db.js";
import { icon } from "../icons.js";
import { esc, addDays, startOfWeek, dayKey, parseDay, weekLabel, shortDate, formatMinutes, plural, pct } from "../util.js";
import { loadAll, CATEGORIES, catColor, rangeStats, goalProgress, focusMinutes, weekReview, experience } from "../data.js";
import { bars, hbar } from "../charts.js";
import { formSheet, toast } from "../ui.js";
import { head, back, onActions } from "./common.js";
import { moodOf } from "./journal.js";

export function levelCard(xp) {
  return `<div class="card level">
    <div class="level-badge">${icon("crown")}<b>${xp.level}</b></div>
    <div class="level-body">
      <h2>Niveau ${xp.level}</h2>
      ${hbar(xp.progress)}
      <small>${xp.into} / ${xp.needed} XP vers le niveau ${xp.level + 1} · ${xp.xp} XP au total</small>
    </div>
  </div>`;
}

export const statsView = {
  title: "Statistiques",
  tab: "profil",
  async render() {
    const all = await loadAll();
    const today = new Date();
    const from30 = addDays(today, -29);
    const r30 = rangeStats(all.habits, all.logSet, from30, today);

    const cats = CATEGORIES.map(c => {
      const hs = all.habits.filter(h => h.category === c);
      const gs = all.goals.filter(g => g.category === c);
      if (!hs.length && !gs.length) return null;
      const r = rangeStats(hs, all.logSet, from30, today);
      const gp = gs.length ? Math.round(gs.reduce((t, g) => t + goalProgress(g), 0) / gs.length) : null;
      return { c, r, gp, hs: hs.length, gs: gs.length };
    }).filter(Boolean);

    const ws = startOfWeek(today);
    const weeks = [];
    for (let i = 7; i >= 0; i--) {
      const s = addDays(ws, -7 * i), e = i === 0 ? today : addDays(s, 6);
      const r = rangeStats(all.habits, all.logSet, s, e);
      weeks.push({ label: shortDate(s).replace(/\.$/, ""), value: r.rate, display: r.due ? r.rate + "%" : "", highlight: i === 0,
        focus: Math.round(focusMinutes(all.focusSessions, s, addDays(s, 7))) });
    }
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const s = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const e = i === 0 ? today : new Date(s.getFullYear(), s.getMonth() + 1, 0);
      const r = rangeStats(all.habits, all.logSet, s, e);
      months.push({ label: s.toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""), value: r.rate, display: r.due ? r.rate + "%" : "", highlight: i === 0 });
    }
    const goalsDone = all.goals.filter(g => g.status === "termine").length;
    const focusTotal = focusMinutes(all.focusSessions);
    const hasHabitData = all.habits.length > 0;

    return `${back("#/profil", "Profil")}
      ${head("Profil", "Statistiques", "Calculées à partir de tes vraies données.")}
      ${levelCard(experience(all))}

      <div class="grid-2 stats">
        <div class="card soft stat"><b>${r30.due ? r30.rate + "%" : "—"}</b><small>Régularité 30 jours</small></div>
        <div class="card soft stat"><b>${all.habitLogs.length}</b><small>Validations d'habitudes</small></div>
        <div class="card soft stat"><b>${formatMinutes(focusTotal)}</b><small>Temps en Focus</small></div>
        <div class="card soft stat"><b>${goalsDone}</b><small>Objectifs terminés</small></div>
      </div>

      <p class="section-title">Progression par catégorie</p>
      <div class="card">${cats.length ? cats.map(x => `<div class="cat-line">
          <div class="cat-head"><span>${`<span class="cat-dot" style="background:${catColor(x.c)}"></span>`}${esc(x.c)}</span>
          <small>${x.hs ? `Habitudes ${x.r.due ? x.r.rate + " %" : "—"}` : ""}${x.hs && x.gs ? " · " : ""}${x.gs ? `Objectifs ${x.gp} %` : ""}</small></div>
          ${hbar(x.hs ? x.r.rate : x.gp, catColor(x.c))}
        </div>`).join("") : "<p>Ajoute des habitudes ou des objectifs pour voir ta progression par catégorie.</p>"}
        ${cats.length ? '<p class="hint">Habitudes : réussite sur 30 jours. Objectifs : progression moyenne.</p>' : ""}
      </div>

      <p class="section-title">Évolution hebdomadaire (régularité)</p>
      <div class="card">${hasHabitData ? bars(weeks, { max: 100 }) : "<p>Pas encore de données.</p>"}</div>

      <p class="section-title">Évolution mensuelle (régularité)</p>
      <div class="card">${hasHabitData ? bars(months, { max: 100 }) : "<p>Pas encore de données.</p>"}</div>

      <p class="section-title">Focus par semaine</p>
      <div class="card">${focusTotal > 0 ? bars(weeks.map(w => ({ label: w.label, value: w.focus, display: w.focus ? formatMinutes(w.focus) : "", highlight: w.highlight }))) : "<p>Aucune session de Focus pour l'instant.</p>"}</div>

      <p class="section-title">Connaissances</p>
      <div class="grid-3">
        <div class="card soft stat"><b>${all.vocab.filter(v => v.learned).length}</b><small>Mots appris</small></div>
        <div class="card soft stat"><b>${all.notes.length}</b><small>Notes</small></div>
        <div class="card soft stat"><b>${all.books.filter(b => b.status === "termine").length}</b><small>Livres lus</small></div>
      </div>
      <p class="hint">Le niveau est symbolique et personnel : il reflète tes efforts, sans comparaison avec qui que ce soit.</p>`;
  }
};

const list = (items, cls) => items.length ? `<ul class="${cls}">${items.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "";

export const bilanView = {
  title: "Bilan",
  tab: "profil",
  async render([wk]) {
    const all = await loadAll();
    const current = startOfWeek();
    let start = wk && /^\d{4}-\d{2}-\d{2}$/.test(wk) ? startOfWeek(parseDay(wk)) : current;
    if (start > current) start = current;
    const r = weekReview(all, start);
    const isCurrent = dayKey(start) === dayKey(current);
    const note = await db.get("reviews", dayKey(start));
    const prev = dayKey(addDays(start, -7)), next = dayKey(addDays(start, 7));
    const empty = !r.habits.due && !r.focus && !r.journal.length && !r.goalsProgressed.length;

    return `${back("#/profil", "Profil")}
      ${head(isCurrent ? "Semaine en cours" : "Bilan hebdomadaire", "Bilan de la semaine", weekLabel(start))}
      <div class="week-nav">
        <a class="btn ghost" href="#/bilan/${prev}" aria-label="Semaine précédente">${icon("chevronLeft")}</a>
        <span>${esc(weekLabel(start))}</span>
        ${isCurrent ? '<span class="btn ghost disabled" aria-hidden="true"></span>' : `<a class="btn ghost" href="#/bilan/${next}" aria-label="Semaine suivante">${icon("chevronRight")}</a>`}
      </div>

      ${empty ? `<div class="card soft empty"><h3>Pas de données cette semaine</h3><p>Le bilan se remplit automatiquement avec tes habitudes, objectifs, sessions Focus et entrées de journal.</p></div>` : `
      <div class="grid-3">
        <div class="card soft stat"><b>${r.habits.done}</b><small>Habitudes accomplies</small></div>
        <div class="card soft stat"><b>${r.habits.due ? r.habits.rate + "%" : "—"}</b><small>Régularité</small></div>
        <div class="card soft stat"><b>${formatMinutes(r.focus)}</b><small>Focus (${r.focusCount})</small></div>
      </div>

      ${r.positives.length ? `<p class="section-title">Points positifs</p><div class="card">${list(r.positives, "bullets ok")}</div>` : ""}
      ${r.improve.length ? `<p class="section-title">Axes d'amélioration</p><div class="card">${list(r.improve, "bullets warn")}</div>` : ""}

      <p class="section-title">Objectifs ayant progressé</p>
      <div class="card">${r.goalsProgressed.length ? r.goalsProgressed.map(x => `<a class="cat-line link-plain" href="#/objectif/${encodeURIComponent(x.g.id)}">
          <div class="cat-head"><span>${esc(x.g.title)}</span><small>${x.before} % → <b>${x.after} %</b></small></div>${hbar(x.after)}</a>`).join("")
        : "<p>Aucun objectif n'a progressé cette semaine.</p>"}</div>

      ${r.perHabit.length ? `<p class="section-title">Détail des habitudes</p><div class="card">${r.perHabit.map(x => `<div class="cat-line">
          <div class="cat-head"><span>${esc(x.h.name)}</span><small>${x.done}/${x.due}</small></div>${hbar(x.rate, catColor(x.h.category))}</div>`).join("")}</div>` : ""}

      <p class="section-title">Réflexions de la semaine</p>
      <div class="card">${r.journal.length ? r.journal.map(j => `<div class="j-mini"><span>${moodOf(j.mood).emoji}</span><div><b>${esc(shortDate(j.date))}</b><p>${esc(j.proud || j.ideas || j.improve || "")}</p></div></div>`).join("")
        : `<p>Aucune entrée de journal cette semaine. <a href="#/journal">Écrire</a></p>`}</div>`}

      <p class="section-title">Ma note sur cette semaine</p>
      <button type="button" class="card note-card" data-act="note">
        ${note?.note ? `<p class="prewrap">${esc(note.note)}</p>` : `<p class="muted">${icon("pen")} Ajoute ta propre conclusion sur la semaine…</p>`}
      </button>`;
  },
  mount(root, rerender, [wk]) {
    onActions(root, {
      note: async () => {
        const start = wk && /^\d{4}-\d{2}-\d{2}$/.test(wk) ? startOfWeek(parseDay(wk)) : startOfWeek();
        const id = dayKey(start);
        const rec = await db.get("reviews", id);
        const v = await formSheet({ title: "Ma note de la semaine", fields: [{ name: "note", label: weekLabel(start), type: "textarea", rows: 6 }], values: rec || {} });
        if (!v || v === "delete") return;
        await db.put("reviews", { ...(rec || {}), id, weekStart: id, note: v.note });
        toast("Note enregistrée.", "success");
      }
    });
  }
};

// Historique des bilans : les 12 dernières semaines.
export const bilansView = {
  title: "Historique des bilans",
  tab: "profil",
  async render() {
    const all = await loadAll();
    const current = startOfWeek();
    const rows = [];
    for (let i = 0; i < 12; i++) {
      const s = addDays(current, -7 * i);
      const r = weekReview(all, s);
      const note = all.reviews.find(x => x.id === dayKey(s));
      if (!r.habits.due && !r.focus && !r.journal.length && !r.goalsProgressed.length && !note) continue;
      rows.push(`<a class="row link" href="#/bilan/${dayKey(s)}">
        <span class="ico">${icon("calendar")}</span>
        <div><b>${esc(weekLabel(s))}</b><small>${r.habits.due ? `Régularité ${r.habits.rate} %` : "Pas d'habitude"} · Focus ${formatMinutes(r.focus)}${r.goalsProgressed.length ? ` · ${plural(r.goalsProgressed.length, "objectif")} ↑` : ""}${note?.note ? " · 📝" : ""}</small></div>
        <span class="chev">${icon("chevronRight")}</span></a>`);
    }
    return `${back("#/profil", "Profil")}
      ${head("Profil", "Historique des bilans", "Tes 12 dernières semaines.")}
      ${rows.length ? `<div class="list">${rows.join("")}</div>` : `<div class="card soft empty"><h3>Aucun bilan</h3><p>Tes bilans apparaîtront ici dès que tu auras des données.</p></div>`}`;
  }
};
