// Page Sauvegarde : export et restauration de toutes les données.
import { icon } from "../icons.js";
import { esc } from "../util.js";
import { exportAll, validateBackup, importAll, getSetting, setSetting, totalRecords, STORES } from "../db.js";
import { toast, confirmDialog } from "../ui.js";

export const BACKUP_REMINDER_DAYS = 7;

export function formatDateTime(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d)) return null;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) +
    " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

// Indique s'il faut rappeler de sauvegarder (seulement s'il y a des données à protéger).
export async function backupStatus() {
  const last = await getSetting("lastBackupAt");
  const total = await totalRecords();
  const days = last ? Math.floor((Date.now() - new Date(last)) / 86400000) : null;
  const due = total > 0 && (days === null || days >= BACKUP_REMINDER_DAYS);
  return { last, days, total, due };
}

async function persistedLabel() {
  try {
    if (navigator.storage?.persisted && await navigator.storage.persisted()) return "Protégé contre l'effacement automatique";
  } catch {}
  return "Ajoute PRIME à l'écran d'accueil et sauvegarde régulièrement";
}

async function doExport() {
  const data = await exportAll();
  const json = JSON.stringify(data, null, 2);
  const name = `prime-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: "application/json" });

  // iPhone : feuille de partage (Enregistrer dans Fichiers, iCloud…).
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Sauvegarde PRIME" });
    } catch (e) {
      if (e.name === "AbortError") return false; // annulé par l'utilisateur
      throw e;
    }
  } else {
    // Ordinateur : téléchargement classique.
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  await setSetting("lastBackupAt", new Date().toISOString());
  return true;
}

async function doImport(file, rerender) {
  let obj;
  try {
    const text = await file.text();
    obj = JSON.parse(text);
  } catch {
    toast("Fichier illisible : ce n'est pas une sauvegarde PRIME.", "error");
    return;
  }
  const check = validateBackup(obj);
  if (!check.ok) { toast(check.error, "error"); return; }

  const current = await totalRecords();
  const lines = Object.entries(check.counts)
    .filter(([n, c]) => c > 0 && n !== "settings")
    .map(([n, c]) => `<li><span>${esc(STORES[n].label)}</span><b>${c}</b></li>`).join("");
  const when = formatDateTime(check.exportedAt);

  const ok = await confirmDialog({
    title: "Restaurer cette sauvegarde ?",
    html: `
      ${when ? `<p>Sauvegarde du <b>${esc(when)}</b>.</p>` : ""}
      ${lines ? `<ul class="counts">${lines}</ul>` : "<p>Cette sauvegarde ne contient aucune donnée.</p>"}
      <p class="warn">Tes données actuelles${current ? ` (${current} élément${current > 1 ? "s" : ""})` : ""} seront <b>entièrement remplacées</b>. Cette action est irréversible.</p>`,
    confirmLabel: "Remplacer mes données",
    danger: true
  });
  if (!ok) return;

  try {
    await importAll(obj);
    toast("Sauvegarde restaurée avec succès.", "success");
    rerender();
  } catch (e) {
    console.error(e);
    toast("La restauration a échoué. Tes données n'ont pas été modifiées.", "error");
  }
}

export const sauvegardeView = {
  title: "Sauvegarde",
  tab: "profil",
  async render() {
    const st = await backupStatus();
    const last = formatDateTime(st.last);
    return `
      <a class="back" href="#/profil"><span class="ico">${icon("chevronLeft")}</span>Profil</a>
      <header class="page-head">
        <p class="eyebrow">Données</p>
        <h1>Sauvegarde</h1>
        <p>Tes données restent sur ton téléphone. Exporte-les régulièrement pour ne jamais les perdre.</p>
      </header>

      ${st.due ? `<div class="card alert"><h2><span class="ico">${icon("alert")}</span>Pense à sauvegarder</h2>
        <p>${st.days === null ? "Tu n'as encore jamais fait de sauvegarde." : `Ta dernière sauvegarde date de ${st.days} jours.`}</p></div>` : ""}

      <div class="card">
        <div class="stat-line"><span>Dernière sauvegarde</span><b>${last ? esc(last) : "Jamais"}</b></div>
        <div class="stat-line"><span>Éléments enregistrés</span><b>${st.total}</b></div>
        <div class="stat-line"><span>Stockage</span><b id="persist">…</b></div>
      </div>

      <button type="button" class="btn primary block" id="btn-export"><span class="ico">${icon("save")}</span>Exporter mes données</button>
      <p class="hint">Crée un fichier JSON avec tes habitudes, objectifs, notes, journal, historique et paramètres. Sur iPhone, choisis « Enregistrer dans Fichiers » ou iCloud Drive.</p>

      <label class="btn ghost block" for="file-import"><span class="ico">${icon("upload")}</span>Restaurer une sauvegarde</label>
      <input type="file" id="file-import" accept="application/json,.json" hidden>
      <p class="hint">Le fichier est vérifié, puis on te demande confirmation avant de remplacer quoi que ce soit.</p>

      <div class="card soft tip">
        <p><b>Important sur iPhone :</b> utilise toujours PRIME depuis son icône sur l'écran d'accueil. Les données de l'app installée sont séparées de celles de Safari.</p>
      </div>`;
  },
  mount(root, rerender) {
    persistedLabel().then(t => { const el = root.querySelector("#persist"); if (el) el.textContent = t; });
    const btn = root.querySelector("#btn-export");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        if (await doExport()) { toast("Sauvegarde exportée.", "success"); rerender(); }
      } catch (e) {
        console.error(e);
        toast("L'export a échoué. Réessaie.", "error");
      } finally { btn.disabled = false; }
    });
    const input = root.querySelector("#file-import");
    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      input.value = "";
      if (f) await doImport(f, rerender);
    });
  }
};
