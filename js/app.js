// PRIME — point d'entrée : navigation, icônes, service worker.
import { icon } from "./icons.js";
import { views } from "./views.js";

const DEFAULT = "accueil";
const viewEl = document.getElementById("view");
const tabs = [...document.querySelectorAll(".tabbar a")];

// Icônes de la barre de navigation.
document.querySelectorAll("[data-icon]").forEach(el => { el.innerHTML = icon(el.dataset.icon); });

function currentRoute() {
  const name = location.hash.replace(/^#\/?/, "").split("/")[0];
  return views[name] ? name : DEFAULT;
}

function render() {
  const name = currentRoute();
  const view = views[name];
  viewEl.innerHTML = view.render();
  // Relance l'animation d'apparition.
  viewEl.style.animation = "none"; void viewEl.offsetWidth; viewEl.style.animation = "";
  tabs.forEach(a => {
    if (a.dataset.tab === name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = name === DEFAULT ? "PRIME" : `${view.title} · PRIME`;
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", render);
if (!location.hash) history.replaceState(null, "", `#/${DEFAULT}`);
render();

// Hors connexion + installation.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
// Demande au navigateur de ne pas effacer les données de PRIME.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
}
