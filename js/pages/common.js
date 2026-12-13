// Morceaux d'interface communs aux pages.
import { esc } from "../util.js";
import { icon } from "../icons.js";

export const head = (eyebrow, title, action = "") => `
  <header class="page-head${action ? " with-action" : ""}">
    <div><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1></div>${action}
  </header>`;

export const addBtn = (act, label) => `<button type="button" class="btn-add" data-act="${act}" aria-label="${esc(label)}">${icon("plus")}</button>`;

export const empty = (ic, title, text, btn = "") => `
  <div class="card empty"><span class="ico">${icon(ic)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p>${btn}</div>`;

export const bar = (value, color) => `<div class="bar"><i style="width:${Math.round(value * 100)}%;background:${esc(color)}"></i></div>`;

// Catégories sous forme de puces de filtre.
export const catChips = (cats, current, all = true) => `
  <div class="chips" role="tablist">
    ${all ? `<button type="button" class="chip ${!current ? "on" : ""}" data-cat="">Toutes</button>` : ""}
    ${cats.map(c => `<button type="button" class="chip ${current === c.id ? "on" : ""}" data-cat="${esc(c.id)}" style="--c:${esc(c.color)}"><i class="cat-dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</button>`).join("")}
  </div>`;

export const catOptions = (cats) => cats.map(c => ({ value: c.id, label: c.name, color: c.color }));
