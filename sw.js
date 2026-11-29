const CACHE = "tally-v10";
const FILES = [
  "./", "index.html", "css/styles.css", "manifest.json",
  "js/app.js", "js/db.js", "js/expenses.js", "js/categories.js", "js/calendar.js",
  "js/recurring.js", "js/dashboard.js", "js/backup.js", "js/reminders.js", "js/lib/dexie.mjs",
  "icons/icon-192.png", "icons/icon-512.png"
];

self.addEventListener("install", e => {
  // one missing file no longer breaks the whole install
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

// show the saved copy instantly, refresh it in the background
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const hit = await cache.match(e.request);
      const net = fetch(e.request)
        .then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; })
        .catch(() => hit);
      return hit || net;
    })
  );
});