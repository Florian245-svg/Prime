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
export function confirmDialog({ title, html = "", confirmLabel = "Confirmer", danger = false }) {
  document.getElementById("toast")?.classList.remove("show");
  return new Promise(resolve => {
    const wrap = document.createElement("div");
    wrap.className = "modal-wrap";
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title">${esc(title)}</h2>
        <div class="modal-body">${html}</div>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-act="cancel">Annuler</button>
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
