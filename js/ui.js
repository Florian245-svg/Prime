// Composants d'interface partagés : notifications (toast) et fenêtre de confirmation.
import { esc } from "./util.js";

let toastTimer;
export function toast(message, type = "info") {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.className = `toast ${type}`;
  el.textContent = message;
  requestAnimationFrame(() => el.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

// Fenêtre de confirmation. Renvoie une promesse : true si confirmé.
export function confirmDialog({ title, html = "", confirmLabel = "Confirmer", cancelLabel = "Annuler", danger = false }) {
  document.getElementById("toast")?.classList.remove("show");
  return new Promise(resolve => {
    const wrap = document.createElement("div");
    wrap.className = "modal-wrap";
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title">${esc(title)}</h2>
        <div class="modal-body">${html}</div>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-act="cancel">${esc(cancelLabel)}</button>
          <button type="button" class="btn ${danger ? "danger" : "primary"}" data-act="ok">${esc(confirmLabel)}</button>
        </div>
      </div>`;
    const close = (val) => {
      wrap.classList.remove("show");
      document.removeEventListener("keydown", onKey);
      setTimeout(() => wrap.remove(), 200);
      resolve(val);
    };
    const onKey = (e) => { if (e.key === "Escape") close(false); };
    wrap.addEventListener("click", e => {
      if (e.target === wrap) return close(false);
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act) close(act === "ok");
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add("show"));
    wrap.querySelector('[data-act="cancel"]').focus();
  });
}

// Formulaire dans une fenêtre. Renvoie les valeurs, "delete" si suppression, ou null si annulé.
// fields: [{ name, label, type: text|textarea|select|date|number|days|range, options:[{value,label}], required, placeholder, min, max }]
export function formSheet({ title, fields, values = {}, submitLabel = "Enregistrer", deletable = false }) {
  document.getElementById("toast")?.classList.remove("show");
  return new Promise(resolve => {
    const wrap = document.createElement("div");
    wrap.className = "modal-wrap";
    const fieldHtml = (f) => {
      const v = values[f.name] ?? f.default ?? "";
      const id = `f-${f.name}`;
      const req = f.required ? "required" : "";
      const ph = f.placeholder ? `placeholder="${esc(f.placeholder)}"` : "";
      let input;
      switch (f.type) {
        case "textarea":
          input = `<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}" ${req} ${ph}>${esc(v)}</textarea>`; break;
        case "select":
          input = `<select id="${id}" name="${f.name}" ${req}>${f.options.map(o =>
            `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>`; break;
        case "days": {
          const sel = Array.isArray(v) ? v : [0, 1, 2, 3, 4, 5, 6];
          input = `<div class="days" id="${id}">${["L", "M", "M", "J", "V", "S", "D"].map((d, i) =>
            `<label class="day"><input type="checkbox" name="${f.name}" value="${i}" ${sel.includes(i) ? "checked" : ""}><span>${d}</span></label>`).join("")}</div>`; break;
        }
        case "colors":
          input = `<div class="swatches" id="${id}">${f.options.map(o =>
            `<label class="swatch"><input type="radio" name="${f.name}" value="${esc(o.value)}" ${String(o.value) === String(v) ? "checked" : ""}><span style="--c:${esc(o.color)}">${o.label ? esc(o.label) : ""}</span></label>`).join("")}</div>`; break;
        case "toggle":
          input = `<label class="toggle"><input type="checkbox" id="${id}" name="${f.name}" ${v ? "checked" : ""}><span></span><em>${esc(f.text || "")}</em></label>`; break;
        case "range":
          input = `<div class="range"><input type="range" id="${id}" name="${f.name}" min="${f.min ?? 0}" max="${f.max ?? 100}" step="${f.step ?? 5}" value="${esc(v || 0)}"><output>${esc(v || 0)}%</output></div>`; break;
        default:
          input = `<input id="${id}" name="${f.name}" type="${f.type || "text"}" value="${esc(v)}" ${req} ${ph} ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""} ${f.list ? `list="${id}-list"` : ""} autocomplete="off">` +
            (f.list ? `<datalist id="${id}-list">${f.list.map(x => `<option value="${esc(x)}">`).join("")}</datalist>` : "");
      }
      const cond = f.showIf ? ` data-showif="${esc(f.showIf[0])}" data-showval="${esc(f.showIf[1])}"` : "";
      return `<div class="field"${cond}><label for="${id}">${esc(f.label)}${f.required || f.type === "toggle" || f.type === "colors" || f.noOpt ? "" : ' <small>(facultatif)</small>'}</label>${input}${f.help ? `<small class="help">${esc(f.help)}</small>` : ""}</div>`;
    };
    wrap.innerHTML = `
      <form class="modal sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" novalidate>
        <h2 id="sheet-title">${esc(title)}</h2>
        <div class="fields">${fields.map(fieldHtml).join("")}</div>
        <p class="form-error" role="alert" hidden></p>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-act="cancel">Annuler</button>
          <button type="submit" class="btn primary">${esc(submitLabel)}</button>
        </div>
        ${deletable ? '<button type="button" class="btn link-danger" data-act="delete">Supprimer</button>' : ""}
      </form>`;
    const form = wrap.querySelector("form");
    const close = (val) => {
      wrap.classList.remove("show");
      document.removeEventListener("keydown", onKey);
      setTimeout(() => wrap.remove(), 200);
      resolve(val);
    };
    const onKey = (e) => { if (e.key === "Escape") close(null); };
    // Champs affichés seulement selon la valeur d'un autre champ.
    const applyShow = () => form.querySelectorAll("[data-showif]").forEach(el => {
      el.hidden = form.elements[el.dataset.showif]?.value !== el.dataset.showval;
    });
    form.addEventListener("change", applyShow);
    applyShow();
    form.querySelectorAll('input[type="range"]').forEach(r => r.addEventListener("input", () => { r.nextElementSibling.textContent = r.value + "%"; }));
    wrap.addEventListener("click", async e => {
      if (e.target === wrap) return close(null);
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "cancel") close(null);
      if (act === "delete") {
        wrap.style.visibility = "hidden";
        const ok = await confirmDialog({ title: "Supprimer ?", html: "<p>Cette action est irréversible.</p>", confirmLabel: "Supprimer", danger: true });
        wrap.style.visibility = "";
        if (ok) close("delete");
      }
    });
    form.addEventListener("submit", e => {
      e.preventDefault();
      const out = {};
      for (const f of fields) {
        if (f.type === "colors") out[f.name] = form.querySelector(`input[name="${f.name}"]:checked`)?.value ?? "";
        else if (f.type === "toggle") out[f.name] = form.elements[f.name].checked;
        else if (f.type === "days") out[f.name] = [...form.querySelectorAll(`input[name="${f.name}"]:checked`)].map(i => Number(i.value));
        else if (f.type === "number" || f.type === "range") { const raw = form.elements[f.name].value; out[f.name] = raw === "" ? null : Number(raw); }
        else out[f.name] = form.elements[f.name].value.trim();
        const empty = out[f.name] === "" || out[f.name] === false || out[f.name] === null || (Array.isArray(out[f.name]) && !out[f.name].length);
        if (f.required && empty && !form.querySelector(`#f-${f.name}`)?.closest("[hidden]")) {
          const err = form.querySelector(".form-error");
          err.textContent = f.type === "days" ? "Choisis au moins un jour." : `Le champ « ${f.label} » est obligatoire.`;
          err.hidden = false;
          form.elements[f.name]?.focus?.();
          return;
        }
      }
      close(out);
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add("show"));
    setTimeout(() => form.querySelector("input:not([type=checkbox]):not([type=range]):not([type=radio]), textarea")?.focus({ preventScroll: true }), 250);
  });
}
