/**
 * Configuración pública del frontend (España completa · 284 salas en 47 provincias).
 * Cero secretos: todas las claves permanecen exclusivamente en Cloudflare Workers.
 */

const PRODUCTION_API_URL = "https://pelis.sergiocobaa.workers.dev";
const LOCAL_WORKER_API_URL = "http://localhost:8787";

export function getApiBaseUrl() {
  if (typeof window !== "undefined") {
    if (window.__CARTELERA_API_URL__) {
      return String(window.__CARTELERA_API_URL__).replace(/\/+$/, "");
    }
    const host = window.location && window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return LOCAL_WORKER_API_URL;
    }
  }
  return PRODUCTION_API_URL;
}

export const TMDB_IMG_W342 = "https://image.tmdb.org/t/p/w342";
export const TMDB_IMG_W500 = "https://image.tmdb.org/t/p/w500";
export const TMDB_IMG_W780 = "https://image.tmdb.org/t/p/w780";

export const LOOKUP_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const LOOKUP_PREFIX = "ce_lookup_v3_";
export const FAVORITE_CINEMAS_KEY = "ce_favorite_cinemas_v1";
export const HIDE_PAST_KEY = "ce_hide_past_showtimes";
export const ONBOARDED_KEY = "ce_onboarded_v1";

export const MIN_FAVORITE_CINEMAS = 1;
export const MAX_FAVORITE_CINEMAS = 6;

export const DEFAULT_FAVORITE_IDS = [
  "madrid--kinepolis-madrid-ciudad-de-la-imagen",
  "madrid--cinesa-proyecciones",
  "cinesa-diagonal",
  "yelmo-maquinista"
];

export const GOOGLE_ICON_SVG =
  '<svg class="google-g-icon" viewBox="0 0 24 24" aria-hidden="true">' +
  '<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>' +
  '<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>' +
  '<path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>' +
  '<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>' +
  "</svg>";

// Mínimo respaldo inmediato mientras carga /src/data/cinemas-spain.json (~2 ms desde Pages/SW)
export const INITIAL_CINEMAS_CATALOG = [
  { id: "madrid--kinepolis-madrid-ciudad-de-la-imagen", name: "Kinépolis Madrid Ciudad de la Imagen", short: "Kinépolis Ciudad de la Imagen", city: "Madrid", province: "Madrid", zone: "Madrid", chain: "Kinépolis", lat: 40.394, lng: -3.7987, webUrl: "https://kinepolis.es/cines/", googleQuery: "cartelera Kinépolis Madrid Ciudad de la Imagen Madrid" },
  { id: "madrid--cinesa-proyecciones", name: "Cinesa Proyecciones", short: "Cinesa Proyecciones", city: "Madrid", province: "Madrid", zone: "Madrid", chain: "Cinesa", lat: 40.4316, lng: -3.7023, webUrl: "https://www.cinesa.es/cines/", googleQuery: "cartelera Cinesa Proyecciones Madrid" },
  { id: "cinesa-diagonal", name: "Cinesa Diagonal", short: "Diagonal", city: "Barcelona", province: "Barcelona", zone: "Barcelona", chain: "Cinesa", lat: 41.3944, lng: 2.1387, webUrl: "https://www.cinesa.es/cines/diagonal/", googleQuery: "cartelera Cinesa Diagonal Barcelona" },
  { id: "yelmo-maquinista", name: "Yelmo La Maquinista", short: "La Maquinista", city: "Barcelona", province: "Barcelona", zone: "Barcelona", chain: "Yelmo", lat: 41.4404, lng: 2.1984, webUrl: "https://cineyelmo.com/es?cinema=westfield-la-maquinista-barcelona", googleQuery: "cartelera Yelmo La Maquinista Barcelona" }
];

export async function loadLocalNationalCatalog() {
  try {
    const res = await fetch("/src/data/cinemas-spain.json");
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) && data.length > 0 ? data : null;
  } catch {
    return null;
  }
}
