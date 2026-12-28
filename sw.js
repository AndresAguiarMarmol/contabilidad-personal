// sw.js — Service Worker con estrategia Network-First estricta (inmune a caché HTTP obsoleta en iOS Safari - Spec 075)
const CACHE_NAME = "contapersonal-v66";
const ASSETS_TO_CACHE = [
  "./",
  "./index.html",
  "./assets/css/styles.css",
  "./assets/js/app.js",
  "./assets/js/i18n.js",
  "./assets/js/mockData.js",
  "./assets/js/storage.js",
  "./assets/js/license.js",
  "./assets/js/financeCalculations.js",
  "./assets/js/dbAdapter.js",
  "./manifest.json"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        ASSETS_TO_CACHE.map((url) =>
          fetch(new Request(url, { cache: "reload" }))
            .then((res) => (res && res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      );
    }).catch(() => {
      // Ignorar fallos de caché en desarrollo
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys.map((k) => {
            if (k !== CACHE_NAME) return caches.delete(k);
            return null;
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

// Estrategia Network-First estricta con revalidación HTTP (cache: "no-cache"):
// Evita que iOS Safari/PWA devuelva versiones obsoletas desde caché HTTP de disco.
// Si no hay conexión, recurre a la copia offline en caché (ignorando ?v=).
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) {
    return;
  }

  const isNavigate = e.request.mode === "navigate";
  const networkReq = new Request(e.request.url, { cache: "no-cache" });

  e.respondWith(
    fetch(networkReq)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(e.request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (isNavigate) return caches.match("./index.html", { ignoreSearch: true });
          return undefined;
        })
      )
  );
});
