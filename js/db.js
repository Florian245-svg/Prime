// PRIME — stockage local (IndexedDB), local-first.
//
// RÈGLES DE COMPATIBILITÉ (à respecter à chaque mise à jour) :
// 1. Ne jamais supprimer ni renommer un magasin (store) existant.
// 2. Pour changer la structure : augmenter DB_VERSION et ajouter une étape dans MIGRATIONS.
//    Une migration transforme les données, elle ne les efface jamais.
// 3. Le service worker ne touche jamais à IndexedDB.
//
// Chaque enregistrement a un champ `id` (sauf `settings` qui utilise `key`).
// Les champs `createdAt` / `updatedAt` sont ajoutés automatiquement : ils serviront
// plus tard à une éventuelle synchronisation cloud.

export const DB_NAME = "prime";
export const DB_VERSION = 2;
export const EXPORT_FORMAT = 2;

// Magasins de la nouvelle PRIME (v2).
export const STORES = {
  settings:   { keyPath: "key", label: "Paramètres" },
  categories: { keyPath: "id",  label: "Catégories" },
  tasks:      { keyPath: "id",  label: "Tâches", indexes: [["date", "date"]] },
  objectives: { keyPath: "id",  label: "Objectifs" },
  learn:      { keyPath: "id",  label: "Apprentissage", indexes: [["catId", "catId"]] }
};

// Magasins de l'ancienne PRIME (v1) : conservés tels quels, jamais supprimés.
const LEGACY = {
  habits: { keyPath: "id" }, habitLogs: { keyPath: "id", indexes: [["habitId", "habitId"], ["date", "date"]] },
  goals: { keyPath: "id" }, vocab: { keyPath: "id" }, notes: { keyPath: "id", indexes: [["section", "section"]] },
  books: { keyPath: "id" }, focusSessions: { keyPath: "id" }, journal: { keyPath: "id", indexes: [["date", "date"]] },
  reviews: { keyPath: "id" }
};

const createStores = (db, defs) => {
  for (const [name, def] of Object.entries(defs)) {
    if (!db.objectStoreNames.contains(name)) {
      const s = db.createObjectStore(name, { keyPath: def.keyPath });
      for (const [idx, path] of def.indexes || []) s.createIndex(idx, path);
    }
  }
};

// Migrations : MIGRATIONS[n] fait passer la base de la version n-1 à la version n.
const MIGRATIONS = {
  1: (db) => createStores(db, { settings: { keyPath: "key" }, ...LEGACY }),
  2: (db) => createStores(db, STORES)
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("IndexedDB n'est pas disponible sur ce navigateur."));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      for (let v = e.oldVersion + 1; v <= DB_VERSION; v++) MIGRATIONS[v]?.(db, req.transaction);
    };
    req.onsuccess = () => {
      const db = req.result;
      // Si une autre fenêtre ouvre une version plus récente, on libère la base.
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error("Impossible d'ouvrir la base de données."));
    req.onblocked = () => reject(new Error("Base bloquée : ferme les autres onglets de PRIME puis réessaie."));
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

const done = (tx) => new Promise((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = () => rej(tx.error);
  tx.onabort = () => rej(tx.error || new Error("Opération annulée."));
});
const result = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

// Petit système d'événements : les pages se mettent à jour dès qu'une donnée change.
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (store) => listeners.forEach(fn => { try { fn(store); } catch (e) { console.error(e); } });

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export async function getAll(store) {
  const db = await openDB();
  return result(db.transaction(store).objectStore(store).getAll());
}

export async function get(store, key) {
  const db = await openDB();
  return result(db.transaction(store).objectStore(store).get(key));
}

export async function put(store, value) {
  const db = await openDB();
  const now = new Date().toISOString();
  const rec = { ...value };
  if (STORES[store].keyPath === "id" && !rec.id) rec.id = uid();
  rec.createdAt ??= now;
  rec.updatedAt = now;
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(rec);
  await done(tx);
  emit(store);
  return rec;
}

export async function remove(store, key) {
  const db = await openDB();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(key);
  await done(tx);
  emit(store);
}

export async function count(store) {
  const db = await openDB();
  return result(db.transaction(store).objectStore(store).count());
}

// Paramètres (clé / valeur).
export async function getSetting(key, fallback = null) {
  const r = await get("settings", key);
  return r ? r.value : fallback;
}
export const setSetting = (key, value) => put("settings", { key, value });

// ---------- Sauvegarde ----------

export async function exportAll() {
  const db = await openDB();
  const names = Object.keys(STORES);
  const tx = db.transaction(names);
  const data = {};
  await Promise.all(names.map(async n => { data[n] = await result(tx.objectStore(n).getAll()); }));
  return { app: "PRIME", format: EXPORT_FORMAT, dbVersion: DB_VERSION, exportedAt: new Date().toISOString(), data };
}

// Vérifie un fichier de sauvegarde. Renvoie { ok, error, counts }.
export function validateBackup(obj) {
  const fail = (error) => ({ ok: false, error });
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return fail("Le fichier n'est pas une sauvegarde valide.");
  if (obj.app !== "PRIME") return fail("Ce fichier ne vient pas de PRIME.");
  if (typeof obj.format !== "number" || obj.format < 2) return fail("Cette sauvegarde vient de l'ancienne PRIME : elle n'est pas compatible avec la nouvelle.");
  if (obj.format > EXPORT_FORMAT) return fail("Cette sauvegarde vient d'une version plus récente de PRIME. Mets l'application à jour puis réessaie.");
  if (!obj.data || typeof obj.data !== "object") return fail("La sauvegarde ne contient pas de données.");
  const counts = {};
  for (const [name, def] of Object.entries(STORES)) {
    const rows = obj.data[name];
    if (rows === undefined) { counts[name] = 0; continue; }
    if (!Array.isArray(rows)) return fail(`Partie « ${def.label} » illisible.`);
    for (const r of rows) {
      if (!r || typeof r !== "object" || r[def.keyPath] === undefined || r[def.keyPath] === null || r[def.keyPath] === "")
        return fail(`Un élément de « ${def.label} » est incomplet.`);
    }
    counts[name] = rows.length;
  }
  return { ok: true, counts, exportedAt: obj.exportedAt || null };
}

// Remplace toutes les données par celles de la sauvegarde, en une seule transaction :
// si une erreur survient, rien n'est modifié.
export async function importAll(obj) {
  const check = validateBackup(obj);
  if (!check.ok) throw new Error(check.error);
  const db = await openDB();
  const names = Object.keys(STORES);
  const tx = db.transaction(names, "readwrite");
  for (const n of names) {
    const s = tx.objectStore(n);
    s.clear();
    for (const r of obj.data[n] || []) s.put(r);
  }
  await done(tx);
  names.forEach(emit);
  return check.counts;
}

export async function totalRecords({ includeSettings = false } = {}) {
  let t = 0;
  for (const n of Object.keys(STORES)) if (includeSettings || n !== "settings") t += await count(n);
  return t;
}
