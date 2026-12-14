// RESELL — « Créer l'annonce » : une photo + quelques infos -> article, modèle, style, mots-clés, prix conseillé.
// Accès réservé : mot de passe admin (secret RESELL_ADMIN) ou code personnel lié à un seul téléphone,
// avec une limite d'annonces par mois. La clé Anthropic (secret ANTHROPIC_API_KEY) ne quitte jamais le serveur.
// Tout est dans des tables à part (ad_*) : les notifications de PRIME, Evolift et Resell ne sont pas touchées.
import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-sonnet-5-5";
const DEF_LIM = 30;
const MAX_FAILS = 10; // essais de code ratés par téléphone et par jour
const ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // sans 0, O, 1, I

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(String(s))));
const month = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const day = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
const rand = (n, alpha) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => alpha[b % alpha.length]).join("");
const normCode = (c) => {
  const s = String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const k = s.startsWith("RSL") && s.length === 9 ? s.slice(3) : s;
  return /^[A-Z0-9]{6}$/.test(k) ? "RSL-" + k : null;
};
const clampLim = (n) => Math.max(1, Math.min(1000, Math.round(Number(n) || DEF_LIM)));

class AdError extends Error {
  constructor(msg, status = 400, extra = {}) { super(msg); this.status = status; this.extra = extra; }
}

export function adTables(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS ad_codes (code TEXT PRIMARY KEY, name TEXT, device TEXT, lim INTEGER, month TEXT, used INTEGER DEFAULT 0, total INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created INTEGER, last INTEGER)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS ad_admin (token TEXT PRIMARY KEY, ph TEXT, device TEXT, created INTEGER)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS ad_fail (device TEXT, day TEXT, n INTEGER, PRIMARY KEY (device, day))`);
}

// Compteur du mois (remis à zéro automatiquement au changement de mois).
const usedNow = (row) => (row && row.month === month() ? row.used || 0 : 0);
const codeOut = (r) => ({ code: r.code, name: r.name, lim: r.lim, used: usedNow(r), total: r.total || 0, active: !!r.active, linked: !!r.device, last: r.last || null });

async function isAdmin(hub, token) {
  if (!token || !hub.env.RESELL_ADMIN) return false;
  const row = hub.sql.exec(`SELECT ph FROM ad_admin WHERE token = ?`, String(token).slice(0, 80)).toArray()[0];
  // Si le mot de passe change dans GitHub, les anciens accès admin ne marchent plus.
  return !!row && row.ph === (await sha(hub.env.RESELL_ADMIN));
}

function adminUse(hub, add = 0) {
  const row = hub.sql.exec(`SELECT v FROM kv WHERE k = 'ad_admin_use'`).toArray()[0];
  let u = row ? JSON.parse(row.v) : { month: month(), used: 0, total: 0 };
  if (u.month !== month()) u = { month: month(), used: 0, total: u.total || 0 };
  if (add) {
    u.used += add; u.total += add;
    hub.sql.exec(`INSERT OR REPLACE INTO kv (k, v) VALUES ('ad_admin_use', ?)`, JSON.stringify(u));
  }
  return u;
}

const deviceCode = (hub, device) => hub.sql.exec(`SELECT * FROM ad_codes WHERE device = ? ORDER BY created DESC LIMIT 1`, device).toArray()[0];

function status(hub, device) {
  const r = deviceCode(hub, device);
  if (!r) return { none: true };
  return { ok: !!r.active, name: r.name, used: usedNow(r), lim: r.lim, active: !!r.active };
}

function failCheck(hub, device) {
  const r = hub.sql.exec(`SELECT n FROM ad_fail WHERE device = ? AND day = ?`, device, day()).toArray()[0];
  if (r && r.n >= MAX_FAILS) throw new AdError("Trop d'essais aujourd'hui. Réessaie demain.", 429);
}
function failAdd(hub, device) {
  hub.sql.exec(`INSERT INTO ad_fail (device, day, n) VALUES (?, ?, 1) ON CONFLICT(device, day) DO UPDATE SET n = n + 1`, device, day());
  hub.sql.exec(`DELETE FROM ad_fail WHERE day < ?`, day());
}

// ---------- Appel à Claude ----------
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["article", "genre", "modele", "style", "matiere", "couleur", "mots_cles", "prix", "prix_min"],
  properties: {
    article: { type: "string", description: "Type d'article, 1 à 3 mots, majuscule au début : Pull, Jean, Veste, Sweat à capuche, Chemise, Baskets…" },
    genre: { type: "string", enum: ["Homme", "Femme", "Unisexe"] },
    modele: { type: "string", description: "Modèle et détails visibles, séparés par des virgules, courts : « Half Zip Col Montant, 1/4 Zip », « 501 Coupe Droite », « Cable Knit Col Rond ». Mots importants avec une majuscule, comme dans un titre Vinted. Vide si rien de notable." },
    style: { type: "string", description: "1 à 3 styles séparés par des virgules, en minuscules : vintage, streetwear, casual, old money, y2k, workwear, sportswear, classique…" },
    matiere: { type: "string", description: "Matière principale si elle se voit ou se devine bien (laine, coton, jean, cuir, polaire…), sinon vide." },
    couleur: { type: "string", description: "Couleur principale en un ou deux mots : Noir, Gris chiné, Bleu marine…" },
    mots_cles: { type: "array", items: { type: "string" }, description: "6 à 10 mots-clés que les acheteurs tapent vraiment dans la recherche Vinted, en minuscules, sans répéter la marque seule ni la taille." },
    prix: { type: "integer", description: "Prix d'affichage conseillé en euros sur Vinted France, avec environ 15 % de marge pour les offres." },
    prix_min: { type: "integer", description: "Prix le plus bas à accepter, en euros." }
  }
};

const SYSTEM = `Tu aides un revendeur Vinted France à préparer ses annonces de vêtements et accessoires de seconde main.
On te donne une photo de l'article en entier et les infos du vendeur. Les infos du vendeur sont toujours vraies : si la photo semble dire autre chose, garde celles du vendeur.
Tu identifies : le type d'article, le genre, le modèle et ses détails visibles (col, zip, coupe, motif, logo, numéro de modèle connu), le style, la matière si elle est évidente, la couleur, les mots-clés de recherche Vinted, et un prix réaliste.
Règles :
- Écris en français courant, comme sur Vinted, sans phrases.
- Ne devine pas une marque, une taille ou un état qui ne sont pas donnés.
- Les mots-clés sont ce que les acheteurs tapent : par exemple « pull col camionneur », « pull vintage homme », « quarter zip », « jean baggy ».
- Le prix vise une vente en une à trois semaines sur Vinted France, en tenant compte de la marque, du type d'article, de l'état et de la demande actuelle.`;

async function generate(hub, data) {
  const img = String(data.image || "");
  const media = ["image/jpeg", "image/png", "image/webp"].includes(data.media) ? data.media : "image/jpeg";
  if (img.length < 1000 || img.length > 2_000_000 || !/^[A-Za-z0-9+/=]+$/.test(img.slice(0, 2000))) throw new AdError("Photo manquante ou trop lourde.");
  if (!hub.env.ANTHROPIC_API_KEY) throw new AdError("Service pas encore prêt.", 503);
  const i = data.info || {};
  const t = (v, n = 60) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
  const lines = [
    ["Marque", t(i.b)], ["État", t(i.et)], ["Couleur", t(i.co)], ["Taille", t(i.t, 20)],
    ["Largeur", t(i.la, 10) && t(i.la, 10) + " cm"], ["Longueur", t(i.lo, 10) && t(i.lo, 10) + " cm"],
    ["Précision sur l'état", t(i.de, 120)]
  ].filter(([, v]) => v).map(([k, v]) => `- ${k} : ${v}`);

  const client = new Anthropic({ apiKey: hub.env.ANTHROPIC_API_KEY, baseURL: hub.env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 60_000 });
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: media, data: img } },
        { type: "text", text: "Infos du vendeur :\n" + (lines.join("\n") || "- (aucune)") }
      ]
    }]
  });
  if (res.stop_reason === "refusal") throw new AdError("Impossible de créer l'annonce avec cette photo. Essaie une autre photo.", 422);
  if (res.stop_reason === "max_tokens") throw new AdError("Réponse incomplète, réessaie.", 502);
  const txt = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let out;
  try { out = JSON.parse(txt); } catch (e) { throw new AdError("Réponse illisible, réessaie.", 502); }
  const s = (v, n = 80) => String(v || "").trim().slice(0, n);
  const prix = Math.max(1, Math.round(Number(out.prix) || 0));
  return {
    article: s(out.article, 40), genre: ["Homme", "Femme", "Unisexe"].includes(out.genre) ? out.genre : "",
    modele: s(out.modele), style: s(out.style, 60), matiere: s(out.matiere, 40), couleur: s(out.couleur, 30),
    mots_cles: (Array.isArray(out.mots_cles) ? out.mots_cles : []).map((x) => s(x, 40)).filter(Boolean).slice(0, 12),
    prix, prix_min: Math.max(1, Math.min(prix, Math.round(Number(out.prix_min) || prix)))
  };
}

// ---------- Routes /ad/* ----------
export async function handleAd(hub, path, data, device) {
  try {
    return await route(hub, path, data, device);
  } catch (e) {
    if (e instanceof AdError) return { status: e.status, body: { error: e.message, ...e.extra } };
    console.log("annonce", e && (e.status || ""), String(e && e.message || e));
    const st = e && e.status;
    const msg = st === 429 || st === 529 ? "Service très demandé, réessaie dans une minute." : st === 402 || /credit/i.test(String(e && e.message)) ? "Service momentanément indisponible." : "Erreur, réessaie.";
    return { status: 502, body: { error: msg } };
  }
}

async function route(hub, path, data, device) {
  const sql = hub.sql;
  const admin = await isAdmin(hub, data.token);

  if (path === "/ad/login") {
    failCheck(hub, device);
    const raw = String(data.code || "").trim().slice(0, 100);
    if (hub.env.RESELL_ADMIN && raw && (await sha(raw)) === (await sha(hub.env.RESELL_ADMIN))) {
      const token = rand(40, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");
      sql.exec(`INSERT INTO ad_admin (token, ph, device, created) VALUES (?, ?, ?, ?)`, token, await sha(hub.env.RESELL_ADMIN), device, Date.now());
      return { body: { admin: true, token, ...adminUse(hub) } };
    }
    const code = normCode(raw);
    const row = code && sql.exec(`SELECT * FROM ad_codes WHERE code = ?`, code).toArray()[0];
    if (!row) { failAdd(hub, device); throw new AdError("Code invalide.", 403); }
    if (!row.active) throw new AdError("Ce code a été désactivé.", 403);
    if (row.device && row.device !== device) throw new AdError("Ce code est déjà utilisé sur un autre téléphone.", 403);
    // Un téléphone = un code : l'ancien code éventuel est libéré.
    sql.exec(`UPDATE ad_codes SET device = NULL WHERE device = ? AND code <> ?`, device, code);
    sql.exec(`UPDATE ad_codes SET device = ? WHERE code = ?`, device, code);
    return { body: status(hub, device) };
  }

  if (path === "/ad/status") {
    if (admin) return { body: { admin: true, ...adminUse(hub) } };
    return { body: status(hub, device) };
  }

  if (path === "/ad/gen") {
    let row = null;
    if (!admin) {
      row = deviceCode(hub, device);
      if (!row) throw new AdError("Entre ton code d'accès.", 401, { need: "code" });
      if (!row.active) throw new AdError("Ce code a été désactivé.", 403, { need: "code" });
      if (usedNow(row) >= row.lim) throw new AdError(`Tu as utilisé tes ${row.lim} annonces de ce mois-ci. Elles reviennent le 1er du mois.`, 429, { used: usedNow(row), lim: row.lim });
      // On réserve l'annonce avant l'appel (évite de dépasser la limite en appuyant plusieurs fois).
      sql.exec(`UPDATE ad_codes SET month = ?, used = ? WHERE code = ?`, month(), usedNow(row) + 1, row.code);
    }
    try {
      const out = await generate(hub, data);
      if (admin) { const u = adminUse(hub, 1); return { body: { ...out, used: u.used, admin: true } }; }
      sql.exec(`UPDATE ad_codes SET total = total + 1, last = ? WHERE code = ?`, Date.now(), row.code);
      const r = sql.exec(`SELECT * FROM ad_codes WHERE code = ?`, row.code).toArray()[0];
      return { body: { ...out, used: usedNow(r), lim: r.lim } };
    } catch (e) {
      if (row) sql.exec(`UPDATE ad_codes SET used = MAX(used - 1, 0) WHERE code = ? AND month = ?`, row.code, month());
      throw e;
    }
  }

  if (path === "/ad/admin") {
    if (!admin) throw new AdError("Accès administrateur expiré : entre à nouveau ton mot de passe.", 401, { need: "admin" });
    const op = String(data.op || "list");
    const code = normCode(data.code);
    const exists = () => { if (!code || !sql.exec(`SELECT 1 FROM ad_codes WHERE code = ?`, code).toArray()[0]) throw new AdError("Code introuvable.", 404); };
    if (op === "create") {
      const name = String(data.name || "").trim().slice(0, 40);
      if (!name) throw new AdError("Écris un prénom.");
      let c;
      do { c = "RSL-" + rand(6, ALPHA); } while (sql.exec(`SELECT 1 FROM ad_codes WHERE code = ?`, c).toArray()[0]);
      sql.exec(`INSERT INTO ad_codes (code, name, device, lim, month, used, total, active, created) VALUES (?, ?, NULL, ?, ?, 0, 0, 1, ?)`, c, name, clampLim(data.lim), month(), Date.now());
      return { body: { code: c, list: list(hub) } };
    }
    if (op === "set") {
      exists();
      if (data.lim != null) sql.exec(`UPDATE ad_codes SET lim = ? WHERE code = ?`, clampLim(data.lim), code);
      if (data.active != null) sql.exec(`UPDATE ad_codes SET active = ? WHERE code = ?`, data.active ? 1 : 0, code);
      if (data.name) sql.exec(`UPDATE ad_codes SET name = ? WHERE code = ?`, String(data.name).trim().slice(0, 40), code);
    } else if (op === "reset") {
      exists();
      sql.exec(`UPDATE ad_codes SET device = NULL WHERE code = ?`, code);
    } else if (op === "delete") {
      exists();
      sql.exec(`DELETE FROM ad_codes WHERE code = ?`, code);
    } else if (op !== "list") throw new AdError("Action inconnue.");
    return { body: { list: list(hub) } };
  }

  throw new AdError("not found", 404);
}

function list(hub) {
  return {
    codes: hub.sql.exec(`SELECT * FROM ad_codes ORDER BY created DESC`).toArray().map(codeOut),
    me: adminUse(hub)
  };
}
