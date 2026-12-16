// RESELL — « Créer l'annonce » : une photo + quelques infos -> article, modèle, style, mots-clés.
// Accès réservé : mot de passe admin (secret RESELL_ADMIN) ou code personnel lié à un seul téléphone,
// avec une limite d'annonces sur 30 jours glissants (chaque annonce « revient » 30 jours après). La clé Anthropic (secret ANTHROPIC_API_KEY) ne quitte jamais le serveur.
// Tout est dans des tables à part (ad_*) : les notifications de PRIME, Evolift et Resell ne sont pas touchées.
import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-sonnet-5-5";
const DEF_LIM = 30;
const WIN = 30 * 864e5; // 30 jours
const ADMIN = "__admin";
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
  try { sql.exec(`ALTER TABLE ad_codes ADD COLUMN canfix INTEGER DEFAULT 0`); } catch (e) { /* déjà là */ }
  sql.exec(`CREATE TABLE IF NOT EXISTS ad_uses (code TEXT, at INTEGER)`);
  sql.exec(`CREATE INDEX IF NOT EXISTS ad_uses_code ON ad_uses (code, at)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS ad_fail (device TEXT, day TEXT, n INTEGER, PRIMARY KEY (device, day))`);
}

// Annonces des 30 derniers jours : chacune redevient disponible 30 jours après sa création.
const usedNow = (hub, code) => hub.sql.exec(`SELECT COUNT(*) AS n FROM ad_uses WHERE code = ? AND at > ?`, code, Date.now() - WIN).toArray()[0].n;
const nextAt = (hub, code) => { const r = hub.sql.exec(`SELECT MIN(at) AS at FROM ad_uses WHERE code = ? AND at > ?`, code, Date.now() - WIN).toArray()[0]; return r && r.at ? r.at + WIN : null; };
const codeOut = (hub, r) => ({ code: r.code, name: r.name, lim: r.lim, used: usedNow(hub, r.code), total: r.total || 0, active: !!r.active, linked: !!r.device, last: r.last || null, canfix: !!r.canfix });

async function isAdmin(hub, token) {
  if (!token || !hub.env.RESELL_ADMIN) return false;
  const row = hub.sql.exec(`SELECT ph FROM ad_admin WHERE token = ?`, String(token).slice(0, 80)).toArray()[0];
  // Si le mot de passe change dans GitHub, les anciens accès admin ne marchent plus.
  return !!row && row.ph === (await sha(hub.env.RESELL_ADMIN));
}

function adminUse(hub) {
  const row = hub.sql.exec(`SELECT v FROM kv WHERE k = 'ad_admin_total'`).toArray()[0];
  return { used: usedNow(hub, ADMIN), total: row ? Number(row.v) : 0 };
}
function adminAdd(hub) {
  hub.sql.exec(`INSERT INTO ad_uses (code, at) VALUES (?, ?)`, ADMIN, Date.now());
  hub.sql.exec(`INSERT INTO kv (k, v) VALUES ('ad_admin_total', '1') ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1`);
}

// ---------- Alertes pour l'admin (vraie notification sur son téléphone) ----------
async function notifyAdmin(hub, title, body, tag) {
  if (!hub.env.RESELL_ADMIN) return 0;
  const ph = await sha(hub.env.RESELL_ADMIN);
  const devs = hub.sql.exec(`SELECT DISTINCT device FROM ad_admin WHERE ph = ?`, ph).toArray().map((r) => r.device);
  let n = 0;
  for (const d of devs) { try { if (await hub.push(d, { title, body, tag, url: "./" })) n++; } catch (e) { console.log("alerte admin", e); } }
  return n;
}
const usedToday = (hub, code) => hub.sql.exec(`SELECT at FROM ad_uses WHERE code = ? AND at > ?`, code, Date.now() - 864e5).toArray()
  .filter((r) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date(r.at)) === day()).length;

// ---------- « Bonne affaire ? » : estimation d'après les ventes de l'admin ----------
// Les ventes de l'admin restent sur le serveur : on ne renvoie qu'un prix et un délai, jamais la liste.
const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
// Familles d'articles : des noms différents pour le même article donnent le même prix.
const FAM = [
  ["quarter zip", /half.?zip|quarter.?zip|quart.?zip|1\/4.?zip|1\/2.?zip|demi.?zip|camionneur|trucker|col zip/],
  ["hoodie", /hoodie|capuche/],
  ["gilet", /gilet|cardigan/],
  ["doudoune", /doudoune|puffer/],
  ["veste", /veste|jacket|blouson/],
  ["jean", /\bjeans?\b|denim|\b5\d\d\b/],
  ["t-shirt", /t.?shirt|tee.?shirt|\btee\b/],
  ["sweat", /sweat|crewneck/],
  ["pull", /\bpull|pullover|tricot|maille|knit/],
  ["polo", /\bpolo\b(?! ralph)/],
  ["chemise", /chemise|\bshirt\b/],
  ["short", /\bshort/],
  ["pantalon", /pantalon|chino|cargo|jogging|jogger/]
];
const fam = (c) => { const n = norm(c); if (!n) return ""; for (const [k, re] of FAM) if (re.test(n)) return k; return n; };
const sameC = (a, b) => { const x = fam(a), y = fam(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
const same = (a, b) => { a = norm(a); b = norm(b); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); };
const med = (a) => { const x = a.slice().sort((m, n) => m - n), k = x.length >> 1; return x.length % 2 ? x[k] : (x[k - 1] + x[k]) / 2; };
const pickSales = (arr, min = 1) => {
  if (arr.length < min) return null;
  const d = arr.filter((x) => x.d != null).map((x) => x.d);
  return { v: med(arr.map((x) => x.v)), d: d.length ? Math.round(med(d)) : null };
};
// Prix corrigés par l'admin (base « Très bon état »), prioritaires pour tout le monde.
const getFix = (hub) => { const r = hub.sql.exec(`SELECT v FROM kv WHERE k = 'ad_fix'`).toArray()[0]; return r ? JSON.parse(r.v) : []; };
const putFix = (hub, list) => hub.sql.exec(`INSERT OR REPLACE INTO kv (k, v) VALUES ('ad_fix', ?)`, JSON.stringify(list));
const fixKey = (b, c) => norm(b) + "|" + fam(c);
function findFix(hub, b, c) {
  const k = fixKey(b, c), list = getFix(hub);
  const f = list.find((x) => x.k === k) || (b && c ? list.find((x) => x.c === fam(c) && x.b && same(x.b, b)) : null);
  return f ? { v: f.v, d: null } : null;
}
function estimateFromAdmin(hub, b, c) {
  const row = hub.sql.exec(`SELECT v FROM kv WHERE k = 'ad_sales'`).toArray()[0];
  const sales = row ? JSON.parse(row.v) : [];
  if (!sales.length) return { x: null, l: null };
  const byB = sales.filter((x) => same(x.b, b)), byC = sales.filter((x) => sameC(x.c, c));
  if (b && c) return { x: pickSales(byB.filter((x) => sameC(x.c, c))), l: pickSales(byB, 2) || pickSales(byC, 2) };
  return { x: b ? pickSales(byB, 2) : pickSales(byC, 2), l: null };
}

const deviceCode = (hub, device) => hub.sql.exec(`SELECT * FROM ad_codes WHERE device = ? ORDER BY created DESC LIMIT 1`, device).toArray()[0];

function status(hub, device) {
  const r = deviceCode(hub, device);
  if (!r) return { none: true };
  return { ok: !!r.active, name: r.name, used: usedNow(hub, r.code), lim: r.lim, active: !!r.active, fx: !!(r.active && r.canfix) };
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
  required: ["article", "genre", "modele", "style", "matiere", "couleur", "mots_cles"],
  properties: {
    article: { type: "string", description: "Type d'article, 1 à 3 mots, majuscule au début : Pull, Jean, Veste, Sweat à capuche, Chemise, Baskets…" },
    genre: { type: "string", enum: ["Homme", "Femme", "Unisexe"] },
    modele: { type: "string", description: "Modèle et détails visibles, séparés par des virgules, courts : « Half Zip Col Montant, 1/4 Zip », « 501 Coupe Droite », « Cable Knit Col Rond ». Mots importants avec une majuscule, comme dans un titre Vinted. Vide si rien de notable." },
    style: { type: "string", description: "1 à 3 styles séparés par des virgules, en minuscules : vintage, streetwear, casual, old money, y2k, workwear, sportswear, classique…" },
    matiere: { type: "string", description: "Matière principale si elle se voit ou se devine bien (laine, coton, jean, cuir, polaire…), sinon vide." },
    couleur: { type: "string", description: "Couleur principale en un ou deux mots : Noir, Gris chiné, Bleu marine…" },
    mots_cles: { type: "array", items: { type: "string" }, description: "6 à 10 mots-clés que les acheteurs tapent vraiment dans la recherche Vinted, en minuscules, sans répéter la marque seule ni la taille." }
  }
};

const SYSTEM = `Tu aides un revendeur Vinted France à préparer ses annonces de vêtements et accessoires de seconde main.
On te donne une photo de l'article en entier et les infos du vendeur. Les infos du vendeur sont toujours vraies : si la photo semble dire autre chose, garde celles du vendeur.
Tu identifies : le type d'article, le genre, le modèle et ses détails visibles (col, zip, coupe, motif, logo, numéro de modèle connu), le style, la matière si elle est évidente, la couleur et les mots-clés de recherche Vinted.
Règles :
- Écris en français courant, comme sur Vinted, sans phrases.
- Ne devine pas une marque, une taille ou un état qui ne sont pas donnés.
- Les mots-clés sont ce que les acheteurs tapent : par exemple « pull col camionneur », « pull vintage homme », « quarter zip », « jean baggy ».`;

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
    ["Défaut", t(i.de, 120)]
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
  return {
    article: s(out.article, 40), genre: ["Homme", "Femme", "Unisexe"].includes(out.genre) ? out.genre : "",
    modele: s(out.modele), style: s(out.style, 60), matiere: s(out.matiere, 40), couleur: s(out.couleur, 30),
    mots_cles: (Array.isArray(out.mots_cles) ? out.mots_cles : []).map((x) => s(x, 40)).filter(Boolean).slice(0, 12)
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

  if (path === "/ad/sales") {
    if (!admin) throw new AdError("Réservé à l'administrateur.", 401, { need: "admin" });
    const list = (Array.isArray(data.sales) ? data.sales : []).slice(0, 5000).map((x) => ({
      b: String(x.b || "").slice(0, 60), c: String(x.c || "").slice(0, 60), v: Number(x.v), d: x.d == null ? null : Math.max(0, Math.round(Number(x.d)) || 0)
    })).filter((x) => x.v > 0 && x.v < 100000 && (x.b || x.c));
    sql.exec(`INSERT OR REPLACE INTO kv (k, v) VALUES ('ad_sales', ?)`, JSON.stringify(list));
    return { body: { ok: true, count: list.length } };
  }

  if (path === "/ad/est") {
    if (!admin) {
      const row = deviceCode(hub, device);
      if (!row || !row.active) throw new AdError("Entre ton code d'accès.", 401, { need: "code" });
    }
    const b = String(data.b || "").slice(0, 60), c = String(data.c || "").slice(0, 60);
    if (!b && !c) return { body: { x: null, l: null } };
    return { body: { ...estimateFromAdmin(hub, b, c), fx: findFix(hub, b, c) } };
  }

  if (path === "/ad/fix") {
    let me = null;
    if (!admin) {
      me = deviceCode(hub, device);
      if (!me || !me.active || !me.canfix) throw new AdError("Tu n'as pas le droit de corriger les prix.", 403);
    }
    let list = getFix(hub);
    if (data.op === "set") {
      const b = String(data.b || "").trim().slice(0, 60), c = String(data.c || "").trim().slice(0, 60), v = Math.round(Number(data.v) * 100) / 100;
      if (!b && !c) throw new AdError("Indique la marque ou l'article.");
      if (!(v > 0 && v < 100000)) throw new AdError("Prix invalide.");
      const k = fixKey(b, c);
      list = list.filter((x) => x.k !== k).concat({ k, b: norm(b), c: fam(c), lb: b, lc: c, v, at: Date.now(), by: me ? me.code : null, byn: me ? me.name : null }).slice(-2000);
      putFix(hub, list);
    } else if (data.op === "del") {
      list = list.filter((x) => x.k !== String(data.k || "") || (me && x.by !== me.code));
      putFix(hub, list);
    }
    return { body: { fixes: list.slice().sort((a, z) => z.at - a.at).map((x) => ({ k: x.k, b: x.lb, c: x.lc, v: x.v, by: x.byn || null, mine: admin || (!!me && x.by === me.code) })) } };
  }

  if (path === "/ad/gen") {
    let row = null, use = null;
    if (!admin) {
      row = deviceCode(hub, device);
      if (!row) throw new AdError("Entre ton code d'accès.", 401, { need: "code" });
      if (!row.active) throw new AdError("Ce code a été désactivé.", 403, { need: "code" });
      const used = usedNow(hub, row.code);
      if (used >= row.lim) throw new AdError(`Tu as utilisé ${row.lim > 1 ? `tes ${row.lim} annonces` : "ton annonce"} des 30 derniers jours.`, 429, { limit: true, used, lim: row.lim, next: nextAt(hub, row.code) });
      // On réserve l'annonce avant l'appel (évite de dépasser la limite en appuyant plusieurs fois).
      use = Date.now() + Math.random();
      sql.exec(`INSERT INTO ad_uses (code, at) VALUES (?, ?)`, row.code, use);
    }
    try {
      const out = await generate(hub, data);
      if (admin) { adminAdd(hub); return { body: { ...out, used: usedNow(hub, ADMIN), admin: true } }; }
      sql.exec(`UPDATE ad_codes SET total = total + 1, last = ? WHERE code = ?`, Date.now(), row.code);
      sql.exec(`DELETE FROM ad_uses WHERE at < ?`, Date.now() - WIN - 864e5);
      const used = usedNow(hub, row.code);
      if (used === row.lim) await notifyAdmin(hub, "Resell · Plafond atteint", `${row.name} a atteint son plafond (${used}/${row.lim}).`, "adm-lim-" + row.code);
      if (usedToday(hub, row.code) === 5) await notifyAdmin(hub, "Resell · Beaucoup d'annonces", `${row.name} a créé 5 annonces aujourd'hui.`, "adm-day-" + row.code);
      return { body: { ...out, used, lim: row.lim } };
    } catch (e) {
      if (row) sql.exec(`DELETE FROM ad_uses WHERE code = ? AND at = ?`, row.code, use);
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
      if (data.canfix != null) sql.exec(`UPDATE ad_codes SET canfix = ? WHERE code = ?`, data.canfix ? 1 : 0, code);
      if (data.name) sql.exec(`UPDATE ad_codes SET name = ? WHERE code = ?`, String(data.name).trim().slice(0, 40), code);
    } else if (op === "reset") {
      exists();
      sql.exec(`UPDATE ad_codes SET device = NULL WHERE code = ?`, code);
    } else if (op === "delete") {
      exists();
      sql.exec(`DELETE FROM ad_codes WHERE code = ?`, code);
      sql.exec(`DELETE FROM ad_uses WHERE code = ?`, code);
    } else if (op === "testnotif") {
      const n = await notifyAdmin(hub, "Resell · Test", "Les alertes admin marchent ! Tu seras prévenu quand quelqu'un atteint son plafond ou crée 5 annonces dans la journée.", "adm-test");
      if (!n) throw new AdError("Notification impossible : active d'abord les notifications de Resell sur ce téléphone (Réglages).");
      return { body: { sent: n, list: list(hub) } };
    } else if (op !== "list") throw new AdError("Action inconnue.");
    return { body: { list: list(hub) } };
  }

  throw new AdError("not found", 404);
}

function list(hub) {
  return {
    codes: hub.sql.exec(`SELECT * FROM ad_codes ORDER BY created DESC`).toArray().map((r) => codeOut(hub, r)),
    me: adminUse(hub)
  };
}
