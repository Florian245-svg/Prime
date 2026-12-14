// PRIME — serveur de notifications.
// Sert aussi à Evolift (fin du repos). Reçoit les rappels depuis les apps et envoie une notification push à l'heure dite.
// Tout est stocké dans un seul Durable Object (SQLite) qui se réveille tout seul (alarme).
import { DurableObject } from "cloudflare:workers";
import { adTables, handleAd } from "./annonce.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...CORS } });
const SUBJECT = "https://florian245-svg.github.io/Prime/";

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    if (url.pathname === "/" ) return json({ ok: true, app: "PRIME push" });
    const hub = env.HUB.get(env.HUB.idFromName("main"));
    return hub.fetch(req);
  }
};

// ---------- Outils base64url ----------
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const concat = (...arrs) => { const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; } return out; };

async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8));
}

// Chiffrement du message (RFC 8291, aes128gcm).
export async function encryptPayload(sub, payload) {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const auth = fromB64u(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const plain = concat(enc.encode(payload), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plain));
  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

// Signature VAPID (RFC 8292).
async function vapidHeader(endpoint, vapid) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const key = await crypto.subtle.importKey("jwk", vapid.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${vapid.publicKey}`;
}

export async function sendPush(sub, data, vapid) {
  const body = await encryptPayload(sub, JSON.stringify(data));
  return fetch(sub.endpoint, {
    method: "POST",
    headers: {
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "TTL": "3600",
      "Urgency": "high",
      "Authorization": await vapidHeader(sub.endpoint, vapid)
    },
    body
  });
}

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, sub TEXT NOT NULL, updated INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reminders (device TEXT, rid TEXT, at INTEGER, title TEXT, body TEXT, PRIMARY KEY (device, rid))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`);
    // Lien à ouvrir au toucher de la notification (ajouté pour Evolift).
    try { this.sql.exec(`ALTER TABLE reminders ADD COLUMN url TEXT`); } catch (e) { /* colonne déjà là */ }
    // Tables de « Créer l'annonce » (Resell), à part des notifications.
    adTables(this.sql);
  }

  async vapid() {
    const row = this.sql.exec(`SELECT v FROM kv WHERE k = 'vapid'`).toArray()[0];
    if (row) return JSON.parse(row.v);
    // Première utilisation : le serveur crée ses propres clés.
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const v = {
      privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey),
      publicKey: b64u(await crypto.subtle.exportKey("raw", pair.publicKey))
    };
    this.sql.exec(`INSERT INTO kv (k, v) VALUES ('vapid', ?)`, JSON.stringify(v));
    return v;
  }

  async fetch(req) {
    const path = new URL(req.url).pathname;
    try {
      if (path === "/vapid" && req.method === "GET") return json({ key: (await this.vapid()).publicKey });
      if (req.method !== "POST") return json({ error: "not found" }, 404);
      const data = await req.json();
      const device = String(data.device || "").slice(0, 64);
      if (!/^[\w-]{8,64}$/.test(device)) return json({ error: "device" }, 400);

      if (path.startsWith("/ad/")) {
        const r = await handleAd(this, path, data, device);
        return json(r.body, r.status || 200);
      }

      if (path === "/subscribe") {
        const s = data.subscription;
        if (!s?.endpoint?.startsWith("https://") || !s.keys?.p256dh || !s.keys?.auth) return json({ error: "subscription" }, 400);
        this.sql.exec(`INSERT OR REPLACE INTO devices (id, sub, updated) VALUES (?, ?, ?)`, device, JSON.stringify(s), Date.now());
        return json({ ok: true });
      }
      if (path === "/schedule") {
        const list = Array.isArray(data.reminders) ? data.reminders.slice(0, 300) : [];
        this.sql.exec(`DELETE FROM reminders WHERE device = ?`, device);
        for (const r of list) {
          const at = Number(r.at);
          if (!r.id || !Number.isFinite(at)) continue;
          const link = typeof r.url === "string" && r.url.startsWith("./") ? r.url.slice(0, 200) : null;
          this.sql.exec(`INSERT OR REPLACE INTO reminders (device, rid, at, title, body, url) VALUES (?, ?, ?, ?, ?, ?)`,
            device, String(r.id).slice(0, 64), at, String(r.title || "PRIME").slice(0, 140), String(r.body || "").slice(0, 200), link);
        }
        await this.planAlarm();
        return json({ ok: true, count: list.length });
      }
      if (path === "/test") {
        const app = String(data.app || "PRIME").slice(0, 30);
        const res = await this.push(device, { title: app, body: "Les notifications marchent ! 🔔", tag: "test", url: "./" });
        return json({ ok: res });
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: String(e.message || e) }, 500);
    }
  }

  async push(device, data) {
    const row = this.sql.exec(`SELECT sub FROM devices WHERE id = ?`, device).toArray()[0];
    if (!row) return false;
    const res = await sendPush(JSON.parse(row.sub), data, await this.vapid());
    if (res.status === 404 || res.status === 410) {
      // Abonnement expiré : on l'oublie.
      this.sql.exec(`DELETE FROM devices WHERE id = ?`, device);
      this.sql.exec(`DELETE FROM reminders WHERE device = ?`, device);
    }
    if (!res.ok) console.log("push", res.status, await res.text().catch(() => ""));
    return res.ok;
  }

  async planAlarm() {
    const next = this.sql.exec(`SELECT MIN(at) AS at FROM reminders`).toArray()[0]?.at;
    if (next == null) return this.ctx.storage.deleteAlarm();
    await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 500));
  }

  async alarm() {
    const now = Date.now();
    const due = this.sql.exec(`SELECT device, rid, at, title, body, url FROM reminders WHERE at <= ?`, now + 1000).toArray();
    for (const r of due) {
      this.sql.exec(`DELETE FROM reminders WHERE device = ? AND rid = ?`, r.device, r.rid);
      // Un rappel en retard de plus d'une heure n'est plus envoyé.
      if (r.at < now - 3600000) continue;
      try { await this.push(r.device, { title: r.title, body: r.body, tag: r.rid, url: r.url || "./#/taches" }); } catch (e) { console.log("push error", e); }
    }
    await this.planAlarm();
  }
}
