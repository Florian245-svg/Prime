// PRIME — point d'entrée : navigation, icônes, service worker.
import { icon } from "./icons.js";
import { views } from "./views.js";
import { openDB } from "./db.js";
import { toast } from "./ui.js";

const DEFAULT = "accueil";
const viewEl = document.getElementById("view");
const tabs = [...document.querySelectorAll(".tabbar a")];

// Icônes de la barre de navigation.
document.querySelectorAll("[data-icon]").forEach(el => { el.innerHTML = icon(el.dataset.icon); });

function currentRoute() {
  const name = location.hash.replace(/^#\/?/, "").split("/")[0];
  return views[name] ? name : DEFAULT;
}

let renderId = 0;
async function render() {
  const id = ++renderId;
  const name = currentRoute();
  const view = views[name];
  const tab = view.tab || name;
  tabs.forEach(a => {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = name === DEFAULT ? "PRIME" : `${view.title} · PRIME`;
  let html;
  try {
    html = await view.render();
  } catch (e) {
    console.error(e);
    html = `<div class="card alert"><h2>Erreur de chargement</h2><p>${String(e.message || e).replace(/</g, "&lt;")}</p></div>`;
  }
  if (id !== renderId) return; // une navigation plus récente a eu lieu
  viewEl.innerHTML = html;
  // Relance l'animation d'apparition.
  viewEl.style.animation = "none"; void viewEl.offsetWidth; viewEl.style.animation = "";
  try { view.mount?.(viewEl, render); } catch (e) { console.error(e); }
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", render);
if (!location.hash) history.replaceState(null, "", `#/${DEFAULT}`);
openDB()
  .catch(e => toast(`Stockage indisponible : ${e.message}`, "error"))
  .finally(render);

// Hors connexion + installation.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
// Demande au navigateur de ne pas effacer les données de PRIME.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
}
