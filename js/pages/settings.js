// Réglages : notifications, catégories, sauvegarde.
import * as db from "../db.js";
import { esc, dayKey } from "../util.js";
import { icon } from "../icons.js";
import { loadCategories, PALETTE } from "../data.js";
import { formSheet, toast, confirmDialog } from "../ui.js";
import { pushState, enablePush, disablePush, testPush, syncReminders } from "../notify.js";

let ctx = null;

const STATE_TEXT = {
  install: ["Installe d'abord PRIME", "Sur iPhone, les notifications ne marchent que si PRIME est sur l'écran d'accueil : bouton Partager › « Sur l'écran d'accueil », puis ouvre PRIME depuis l'icône."],
  unsupported: ["Pas disponible", "Ce téléphone ne gère pas les notifications web (iOS 16.4 minimum)."],
  noserver: ["Serveur pas encore branché", "Le petit serveur de notifications n'est pas encore en ligne. En attendant, PRIME sonne et affiche une alerte quand l'app est ouverte."],
  denied: ["Notifications bloquées", "Va dans Réglages iPhone › Notifications › PRIME et active-les."],
  off: ["Désactivées", "Active-les pour être prévenu à l'heure de tes tâches, même app fermée."],
  on: ["Activées ✅", "Tu reçois une notification (avec son) à l'heure de chaque tâche qui a un rappel."]
};

async function catForm(cat = null, count = 0) {
  const res = await formSheet({
    title: cat ? "Modifier la catégorie" : "Nouvelle catégorie",
    values: cat || { color: PALETTE[4] },
    deletable: !!cat && !cat.core,
    fields: [
      { name: "name", label: "Nom", required: true, placeholder: "Ex. : Lecture" },
      { name: "color", label: "Couleur", type: "colors", options: PALETTE.map(c => ({ value: c, color: c })) }
    ]
  });
  if (!res) return;
  if (res === "delete") { await db.remove("categories", cat.id); toast("Catégorie supprimée"); return; }
  await db.put("categories", { ...(cat || { order: 10 + count }), name: res.name, color: res.color || PALETTE[4] });
  toast("Catégorie enregistrée", "success");
}

export default {
  async render() {
    const [cats, state, server] = await Promise.all([loadCategories(), pushState(), db.getSetting("pushServer", "")]);
    ctx = { cats };
    const [st, txt] = STATE_TEXT[state];
    return `
      <a class="back" href="#/accueil">${icon("chevronLeft")}Accueil</a>
      <header class="page-head"><p class="eyebrow">PRIME</p><h1>Réglages</h1></header>

      <h2 class="section-title">Notifications</h2>
      <div class="card">
        <h2><span class="ico">${icon("bell")}</span>${esc(st)}</h2>
        <p>${esc(txt)}</p>
        ${state === "off" ? `<button type="button" class="btn primary block mt" data-act="push-on">${icon("bell")}Activer les notifications</button>` : ""}
        ${state === "on" ? `<div class="grid-2 mt"><button type="button" class="btn ghost" data-act="push-test">Tester</button><button type="button" class="btn ghost" data-act="push-off">Désactiver</button></div>` : ""}
        <details class="mt adv"><summary>Avancé</summary>
          <form data-form="server" class="add-inline">
            <input class="input" name="url" type="url" value="${esc(server)}" placeholder="Adresse du serveur (https://…)" aria-label="Adresse du serveur">
            <button class="btn ghost" aria-label="Enregistrer">${icon("tick")}</button>
          </form>
        </details>
      </div>

      <div class="section-row"><h2 class="section-title">Catégories</h2><button type="button" class="link-btn" data-act="cat-add">${icon("plus")}Ajouter</button></div>
      <div class="list">${cats.map(c => `
        <button type="button" class="row link cat-row" data-cat-edit="${esc(c.id)}">
          <i class="swatch-dot" style="background:${esc(c.color)}"></i>
          <div><b>${esc(c.name)}</b>${c.core ? "<small>Carré de l'accueil</small>" : ""}</div>
          <span class="chev">${icon("chevronRight")}</span>
        </button>`).join("")}</div>

      <h2 class="section-title">Sauvegarde</h2>
      <div class="card">
        <p>Tes données restent sur ce téléphone. Fais une sauvegarde de temps en temps (fichier à garder dans Fichiers ou iCloud).</p>
        <div class="grid-2 mt">
          <button type="button" class="btn ghost" data-act="export">${icon("save")}Exporter</button>
          <label class="btn ghost">${icon("upload")}Importer<input type="file" accept="application/json,.json" hidden data-act="import"></label>
        </div>
      </div>
      <p class="hint center">PRIME · Become your best self</p>
    `;
  },
  mount(root, refresh) {
    const run = (fn, ok) => async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await fn(); if (ok) toast(ok, "success"); } catch (err) { toast(err.message, "error"); }
      b.disabled = false; refresh();
    };
    root.querySelector('[data-act="push-on"]')?.addEventListener("click", run(enablePush, "Notifications activées"));
    root.querySelector('[data-act="push-off"]')?.addEventListener("click", run(disablePush, "Notifications désactivées"));
    root.querySelector('[data-act="push-test"]')?.addEventListener("click", run(testPush, "Notification envoyée : elle arrive dans quelques secondes"));
    root.querySelector('[data-form="server"]').addEventListener("submit", async e => {
      e.preventDefault();
      await db.setSetting("pushServer", e.target.elements.url.value.trim());
      syncReminders().catch(() => {});
      toast("Adresse enregistrée", "success");
    });
    root.querySelector('[data-act="cat-add"]').addEventListener("click", () => catForm(null, ctx.cats.length));
    root.querySelectorAll("[data-cat-edit]").forEach(b => b.addEventListener("click", () => catForm(ctx.cats.find(c => c.id === b.dataset.catEdit))));
    root.querySelector('[data-act="export"]').addEventListener("click", async () => {
      const data = await db.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
      const name = `prime-sauvegarde-${dayKey()}.json`;
      const file = new File([blob], name, { type: "application/json" });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; } }
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
    root.querySelector('[data-act="import"]').addEventListener("change", async e => {
      const f = e.target.files[0]; e.target.value = "";
      if (!f) return;
      let obj;
      try { obj = JSON.parse(await f.text()); } catch { return toast("Fichier illisible", "error"); }
      const check = db.validateBackup(obj);
      if (!check.ok) return toast(check.error, "error");
      const total = Object.entries(check.counts).filter(([k]) => k !== "settings").reduce((s, [, n]) => s + n, 0);
      if (!await confirmDialog({ title: "Restaurer la sauvegarde ?", html: `<p>${total} éléments seront restaurés. <b>Les données actuelles seront remplacées.</b></p>`, confirmLabel: "Restaurer", danger: true })) return;
      try { await db.importAll(obj); toast("Sauvegarde restaurée", "success"); } catch (err) { toast(err.message, "error"); }
    });
  }
};
