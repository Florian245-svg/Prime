// PRIME : fonctionne hors connexion + reçoit les notifications des tâches.
// Change VERSION à chaque mise à jour. Le service worker ne touche JAMAIS aux données
// (IndexedDB) : il ne gère que les fichiers de l'application.
const VERSION = "prime-v6";
const FILES = [
  "./", "./index.html", "./manifest.webmanifest", "./css/style.css",
  "./js/app.js", "./js/views.js", "./js/db.js", "./js/data.js", "./js/ui.js", "./js/util.js", "./js/icons.js", "./js/notify.js",
  "./js/pages/common.js", "./js/pages/taskui.js", "./js/pages/home.js", "./js/pages/tasks.js", "./js/pages/goals.js",
  "./js/pages/learn.js", "./js/pages/settings.js",
  "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("prime-") && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord (pour recevoir les mises à jour), cache en secours hors connexion.
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./index.html")))
  );
});

// Notification envoyée par le serveur PRIME à l'heure d'une tâche.
self.addEventListener("push", e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(data.title || "PRIME", {
    body: data.body || "C'est l'heure !",
    tag: data.tag || undefined,
    icon: "icon-192.png",
    badge: "icon-192.png",
    silent: false,
    requireInteraction: true,
    data: { url: data.url || "./#/accueil" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if ("focus" in c) { c.navigate?.(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
