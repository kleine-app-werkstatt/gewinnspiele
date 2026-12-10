// Offline-Cache. Bei Änderungen VERSION erhöhen.
const VERSION = "gs-2";
const SHELL = ["./", "index.html", "styles.css", "app.js", "fill.min.js", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png",
  "fonts/nunito-latin-wght-normal.woff2", "fonts/nunito-latin-ext-wght-normal.woff2"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const fresh = (req) => new Request(req.url, { cache: "no-cache", credentials: "same-origin" });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const key = url.pathname.includes("/data/") ? "data/gewinnspiele.json" : null;
  // Netz zuerst (neue Gewinnspiele und Updates sofort), offline aus dem Cache
  e.respondWith(fetch(fresh(e.request)).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(VERSION).then((ca) => ca.put(key || e.request, c)); }
    return r;
  }).catch(() => key ? caches.match(key) : caches.match(e.request, { ignoreSearch: true })));
});
