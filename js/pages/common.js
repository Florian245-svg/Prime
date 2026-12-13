// Éléments de page partagés.
import { icon } from "../icons.js";
import { esc } from "../util.js";

export const head = (eyebrow, title, sub = "", action = "") => `
  <header class="page-head${action ? " with-action" : ""}">
    <div>
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h1>${esc(title)}</h1>
      ${sub ? `<p>${esc(sub)}</p>` : ""}
    </div>
    ${action}
  </header>`;

export const addBtn = (act, label = "Ajouter") =>
  `<button type="button" class="btn-add" data-act="${act}" aria-label="${esc(label)}">${icon("plus")}</button>`;

export const empty = (ic, title, text, action = "") => `
  <div class="card soft empty">
    <div class="ico">${icon(ic)}</div>
    <h3>${esc(title)}</h3>
    <p>${esc(text)}</p>
    ${action}
  </div>`;

export const back = (href, label) =>
  `<a class="back" href="${href}"><span class="ico">${icon("chevronLeft")}</span>${esc(label)}</a>`;

export const notFound = (href, label) => `${back(href, label)}
  <div class="card soft empty"><h3>Élément introuvable</h3><p>Il a peut-être été supprimé.</p></div>`;

// Délégation des clics : handlers = { act: (el, event) => … }
export function onActions(root, handlers) {
  root.addEventListener("click", async e => {
    const el = e.target.closest("[data-act]");
    if (!el || !root.contains(el)) return;
    const fn = handlers[el.dataset.act];
    if (!fn) return;
    e.preventDefault();
    try { await fn(el, e); } catch (err) { console.error(err); (await import("../ui.js")).toast("Une erreur est survenue. Réessaie.", "error"); }
  });
}

export const catDot = (color) => `<span class="cat-dot" style="background:${color}"></span>`;
