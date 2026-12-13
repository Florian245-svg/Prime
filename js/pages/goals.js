// Objectifs : par catégorie, avec sous-objectifs à cocher qui font avancer les barres.
import * as db from "../db.js";
import { esc, shortDate } from "../util.js";
import { uid } from "../db.js";
import { icon } from "../icons.js";
import { loadCategories, catOf, objProgress, catProgress } from "../data.js";
import { head, addBtn, empty, bar, catChips, catOptions } from "./common.js";
import { formSheet, toast, confirmDialog } from "../ui.js";

let ctx = null;

async function goalForm(cats, goal = null, catId = "") {
  const res = await formSheet({
    title: goal ? "Modifier l'objectif" : "Nouvel objectif",
    values: goal || { catId: catId || cats[0]?.id },
    deletable: !!goal,
    fields: [
      { name: "title", label: "Objectif", required: true, placeholder: "Ex. : Prendre 5 kg de muscle" },
      { name: "catId", label: "Catégorie", type: "colors", options: catOptions(cats) },
      { name: "deadline", label: "Échéance", type: "date" },
      ...(goal ? [] : [{ name: "subs", label: "Sous-objectifs (un par ligne)", type: "textarea", rows: 4, placeholder: "Ex. :\nManger 3 000 kcal par jour\nS'entraîner 4 fois par semaine" }])
    ]
  });
  if (!res) return null;
  if (res === "delete") { await db.remove("objectives", goal.id); toast("Objectif supprimé"); location.hash = "#/objectifs"; return null; }
  const subs = goal ? goal.subs : (res.subs || "").split("\n").map(s => s.trim()).filter(Boolean).map(title => ({ id: uid(), title, done: false }));
  const rec = await db.put("objectives", { ...(goal || {}), title: res.title, catId: res.catId || cats[0]?.id, deadline: res.deadline, subs: subs || [] });
  toast(goal ? "Objectif modifié" : "Objectif ajouté", "success");
  return rec;
}

const subRow = (o, s) => `
  <div class="sub ${s.done ? "done" : ""}">
    <button type="button" class="check sm ${s.done ? "on" : ""}" data-sub="${esc(o.id)}|${esc(s.id)}" aria-pressed="${s.done}" aria-label="${s.done ? "Décocher" : "Cocher"} ${esc(s.title)}">${icon("tick")}</button>
    <span>${esc(s.title)}</span>
  </div>`;

function goalCard(o, cats, { full = false } = {}) {
  const c = catOf(cats, o.catId), p = objProgress(o), subs = o.subs || [];
  const shown = full ? subs : subs.filter(s => !s.done).slice(0, 4);
  return `
    <article class="card goal" style="--c:${esc(c.color)}">
      <div class="goal-top">
        <span class="tag" style="color:${esc(c.color)}"><i class="cat-dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</span>
        ${o.deadline ? `<span class="tag">${icon("calendar")}${esc(shortDate(o.deadline))}</span>` : ""}
        <b class="goal-pct" style="color:${esc(c.color)}">${Math.round(p * 100)}%</b>
      </div>
      ${full ? `<h3>${esc(o.title)}</h3>` : `<a class="link-plain" href="#/objectif/${esc(o.id)}"><h3>${esc(o.title)} <span class="chev">${icon("chevronRight")}</span></h3></a>`}
      ${bar(p, c.color)}
      <small class="goal-meta">${subs.length ? `${subs.filter(s => s.done).length} / ${subs.length} sous-objectifs` : (o.done ? "Atteint ✅" : "Aucun sous-objectif")}</small>
      ${shown.length ? `<div class="subs">${shown.map(s => subRow(o, s)).join("")}</div>` : ""}
      ${!full && subs.length > shown.length ? `<a class="more" href="#/objectif/${esc(o.id)}">Voir les ${subs.length} sous-objectifs</a>` : ""}
      ${!subs.length ? `<button type="button" class="btn ghost block mt" data-done="${esc(o.id)}">${o.done ? "Marquer comme non atteint" : "Marquer comme atteint"}</button>` : ""}
    </article>`;
}

async function toggleSub(key) {
  const [oid, sid] = key.split("|");
  const o = await db.get("objectives", oid);
  const s = o?.subs?.find(x => x.id === sid);
  if (!s) return;
  s.done = !s.done;
  await db.put("objectives", o);
  if (objProgress(o) >= 1 && s.done) toast("Objectif atteint ! 🏆", "success");
}

function bindCards(root) {
  root.addEventListener("click", async e => {
    const sb = e.target.closest("[data-sub]");
    if (sb) { sb.classList.toggle("on"); navigator.vibrate?.(15); return toggleSub(sb.dataset.sub); }
    const dn = e.target.closest("[data-done]");
    if (dn) { const o = await db.get("objectives", dn.dataset.done); o.done = !o.done; await db.put("objectives", o); }
  });
}

export default {
  async render(params) {
    const [cats, objectives] = await Promise.all([loadCategories(), db.getAll("objectives")]);
    const cat = cats.some(c => c.id === params[0]) ? params[0] : "";
    ctx = { cats, cat };
    const list = objectives.filter(o => !cat || o.catId === cat)
      .sort((a, b) => (objProgress(a) >= 1) - (objProgress(b) >= 1) || (a.createdAt || "").localeCompare(b.createdAt || ""));
    const c = cat && catOf(cats, cat);
    const p = cat && catProgress(objectives, cat);
    return `
      ${head("Progression", "Objectifs", addBtn("add", "Ajouter un objectif"))}
      ${catChips(cats, cat)}
      ${cat ? `<div class="card cat-sum" style="--c:${esc(c.color)}"><div class="cat-head"><b>${esc(c.name)}</b><b style="color:${esc(c.color)}">${Math.round(p.value * 100)}%</b></div>${bar(p.value, c.color)}<small class="goal-meta">${p.done} atteint(s) sur ${p.count}</small></div>` : ""}
      ${list.length ? list.map(o => goalCard(o, cats)).join("")
        : empty("target", "Aucun objectif", cat ? "Ajoute ton premier objectif dans cette catégorie." : "Fixe-toi un objectif et découpe-le en petites étapes à cocher.", `<button type="button" class="btn primary" data-act="add">${icon("plus")}Ajouter un objectif</button>`)}
    `;
  },
  mount(root) {
    bindCards(root);
    root.querySelectorAll('[data-act="add"]').forEach(b => b.addEventListener("click", () => goalForm(ctx.cats, null, ctx.cat)));
    root.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => { location.hash = `#/objectifs${b.dataset.cat ? "/" + b.dataset.cat : ""}`; }));
  }
};

let dctx = null;
export const goalDetail = {
  async render(params) {
    const [cats, o] = await Promise.all([loadCategories(), db.get("objectives", params[0] || "")]);
    dctx = { cats, o };
    if (!o) return `<a class="back" href="#/objectifs">${icon("chevronLeft")}Objectifs</a>${empty("target", "Objectif introuvable", "Il a peut-être été supprimé.")}`;
    return `
      <a class="back" href="#/objectifs/${esc(o.catId)}">${icon("chevronLeft")}Objectifs</a>
      ${goalCard(o, cats, { full: true })}
      <form class="add-inline" data-form="sub">
        <input class="input" name="t" placeholder="Ajouter un sous-objectif" autocomplete="off" aria-label="Nouveau sous-objectif">
        <button class="btn primary" aria-label="Ajouter">${icon("plus")}</button>
      </form>
      ${(o.subs || []).length ? `<h2 class="section-title">Gérer les sous-objectifs</h2>
        <div class="list">${o.subs.map(s => `<div class="row slim"><div><b>${esc(s.title)}</b></div>
          <button type="button" class="icon-btn" data-rename="${esc(s.id)}" aria-label="Renommer">${icon("edit")}</button>
          <button type="button" class="icon-btn" data-del="${esc(s.id)}" aria-label="Supprimer">${icon("trash")}</button></div>`).join("")}</div>` : ""}
      <button type="button" class="btn ghost block mt" data-act="edit">${icon("edit")}Modifier l'objectif</button>
    `;
  },
  mount(root) {
    const { cats, o } = dctx;
    if (!o) return;
    bindCards(root);
    root.querySelector('[data-act="edit"]').addEventListener("click", () => goalForm(cats, o));
    root.querySelector('[data-form="sub"]').addEventListener("submit", async e => {
      e.preventDefault();
      const t = e.target.elements.t.value.trim();
      if (!t) return;
      const cur = await db.get("objectives", o.id);
      cur.subs = [...(cur.subs || []), { id: uid(), title: t, done: false }];
      await db.put("objectives", cur);
      setTimeout(() => document.querySelector('[data-form="sub"] input')?.focus({ preventScroll: true }), 80);
    });
    root.addEventListener("click", async e => {
      const rn = e.target.closest("[data-rename]"), dl = e.target.closest("[data-del]");
      if (!rn && !dl) return;
      const cur = await db.get("objectives", o.id);
      const s = cur.subs.find(x => x.id === (rn || dl).dataset[rn ? "rename" : "del"]);
      if (rn) {
        const r = await formSheet({ title: "Renommer", values: { title: s.title }, fields: [{ name: "title", label: "Sous-objectif", required: true }] });
        if (!r) return;
        s.title = r.title;
      } else {
        if (!await confirmDialog({ title: "Supprimer ce sous-objectif ?", html: `<p>${esc(s.title)}</p>`, confirmLabel: "Supprimer", danger: true })) return;
        cur.subs = cur.subs.filter(x => x !== s);
      }
      await db.put("objectives", cur);
    });
  }
};
