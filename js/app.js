// PRIME — point d'entrée : navigation, mises à jour en direct, service worker.
import { icon } from "./icons.js";
import { views } from "./views.js";
import { openDB, onChange } from "./db.js";
import { toast } from "./ui.js";
import { finalizeFocusIfDone } from "./pages/focus.js";

const DEFAULT = "accueil";
const viewEl = document.getElementById("view");
const tabs = [...document.querySelectorAll(".tabbar a")];

// Icônes de la barre de navigation.
document.querySelectorAll("[data-icon]").forEach(el => { el.innerHTML = icon(el.dataset.icon); });

function currentRoute() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const name = views[parts[0]] ? parts[0] : DEFAULT;
  return { name, params: views[parts[0]] ? parts.slice(1) : [] };
}

let renderId = 0;
let mounted = null;
let lastKey = "";

// nav = true lors d'un changement de page (remonte en haut), false lors d'une mise à jour des données.
async function render(nav = true) {
  const id = ++renderId;
  const { name, params } = currentRoute();
  const view = views[name];
  const key = name + "/" + params.join("/");
  if (key !== lastKey) nav = true;
  const tab = view.tab || name;
  tabs.forEach(a => {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = name === DEFAULT ? "PRIME" : `${view.title} · PRIME`;
  let html;
  try {
    html = await view.render(params);
  } catch (e) {
    console.error(e);
    html = `<div class="card alert"><h2>Erreur de chargement</h2><p>${String(e.message || e).replace(/</g, "&lt;")}</p></div>`;
  }
  if (id !== renderId) return; // une navigation plus récente a eu lieu
  try { mounted?.unmount?.(); } catch {}
  const y = window.scrollY;
  viewEl.innerHTML = `<div class="page">${html}</div>`;
  const root = viewEl.firstElementChild;
  if (nav) { viewEl.style.animation = "none"; void viewEl.offsetWidth; viewEl.style.animation = ""; }
  mounted = view;
  lastKey = key;
  try { view.mount?.(root, () => render(false), params); } catch (e) { console.error(e); }
  window.scrollTo(0, nav ? 0 : y);
}

window.addEventListener("hashchange", () => render(true));
if (!location.hash) history.replaceState(null, "", `#/${DEFAULT}`);

// Le tableau de bord et toutes les pages se mettent à jour dès qu'une donnée change.
let pending = null;
onChange(() => { clearTimeout(pending); pending = setTimeout(() => render(false), 30); });

// En revenant sur l'app (iPhone déverrouillé, changement de jour…), on rafraîchit.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") finalizeFocusIfDone().finally(() => render(false));
});

openDB()
  .then(() => finalizeFocusIfDone())
  .catch(e => toast(`Stockage indisponible : ${e.message}`, "error"))
  .finally(() => render(true));

// Hors connexion + installation.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
// Demande au navigateur de ne pas effacer les données de PRIME.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
}
