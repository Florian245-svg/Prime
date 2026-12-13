// PRIME : fonctionne hors connexion.
// Change VERSION à chaque mise à jour. Le service worker ne touche JAMAIS aux données
// (IndexedDB) : il ne gère que les fichiers de l'application.
const VERSION = "prime-v3";
const FILES = [
  "./", "./index.html", "./manifest.webmanifest", "./css/style.css",
  "./js/app.js", "./js/views.js", "./js/db.js", "./js/data.js", "./js/ui.js", "./js/util.js", "./js/icons.js", "./js/charts.js",
  "./js/pages/common.js", "./js/pages/home.js", "./js/pages/habits.js", "./js/pages/goals.js", "./js/pages/knowledge.js",
  "./js/pages/focus.js", "./js/pages/journal.js", "./js/pages/stats.js", "./js/pages/profile.js", "./js/pages/backup.js",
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
