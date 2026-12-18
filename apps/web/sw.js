/**
 * Service Worker · Cartelera Express
 * Estrategia:
 * - App Shell: precache + stale-while-revalidate.
 * - API GET (/api/movies, /api/showtimes, /api/cinemas): network-first con respaldo en caché (nunca cachea respuestas de error ni showtimes vacíos).
 * - Navegación sin conexión: devuelve index.html cacheado o /offline.html.
 */

const CACHE_VERSION = "cartelera-v6";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const API_CACHE = `${CACHE_VERSION}-api`;

const BYPASS_PATHS = new Set([
  "/robots.txt",
  "/sitemap.xml"
]);

const APP_SHELL_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.json",
  "/styles/main.css",
  "/icons/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/tmdb-logo.svg",
  "/src/main.js",
  "/src/config.js",
  "/src/data/cinemas-spain.json",
  "/src/titleMatch.js",
  "/src/storage.js",
  "/src/timeUtils.js",
  "/src/api.js",
  "/src/share.js",
  "/src/pwa.js",
  "/src/ui/dateStrip.js",
  "/src/ui/movieGrid.js",
  "/src/ui/schedule.js",
  "/src/ui/detailModal.js",
  "/src/ui/cinemaMap.js",
  "/src/ui/cinemaPicker.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

async function shouldCacheApiResponse(url, response) {
  if (!response || !response.ok) return false;
  if (!url.pathname.startsWith("/api/")) return false;
  if (url.pathname === "/api/showtimes") {
    try {
      const data = await response.clone().json();
      return Boolean(data && Array.isArray(data.movies) && data.movies.length > 0);
    } catch {
      return false;
    }
  }
  return true;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Nunca interceptar archivos de rastreo/SEO (robots.txt, sitemap.xml)
  if (url.origin === self.location.origin && BYPASS_PATHS.has(url.pathname)) {
    return;
  }

  // Peticiones a la API del Worker: stale-while-revalidate validando respuestas no vacías
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then(async (res) => {
            if (await shouldCacheApiResponse(url, res)) {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const netRes = await networkPromise;
        return netRes || new Response(JSON.stringify({ error: "Sin conexión" }), {
          status: 503,
          headers: { "Content-Type": "application/json; charset=utf-8" }
        });
      })
    );
    return;
  }

  // Navegación HTML
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const contentType = res.headers.get("content-type") || "";
          if (res && res.ok && contentType.includes("text/html")) {
            const copy = res.clone();
            caches.open(STATIC_CACHE).then((c) => c.put("/index.html", copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match("/index.html");
          return cached || caches.match("/offline.html");
        })
    );
    return;
  }

  // Recursos estáticos del mismo origen: stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(fetchPromise);
          return cached;
        }
        return (await fetchPromise) || caches.match("/offline.html");
      })
    );
  }
});
