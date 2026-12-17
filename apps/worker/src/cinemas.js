/**
 * Catálogo Nacional · España completa (284 salas verificadas en 47 provincias).
 * - Los datos viven en ./data/cinemas-spain.json (generados y verificados con `npm run build:catalog`).
 * - El Cron Trigger precalienta en 2 tandas de 12 las 24 salas con más demanda de las grandes capitales
 *   (<= 15 fetch() por tanda); el resto de España se cachea bajo demanda los 7 días de golpe en KV (12h).
 */

import rawCinemas from "./data/cinemas-spain.json" with { type: "json" };

export const DEFAULT_FAVORITE_IDS = [
  "madrid--kinepolis-madrid-ciudad-de-la-imagen",
  "madrid--cinesa-proyecciones",
  "cinesa-diagonal",
  "yelmo-maquinista"
];

export const CINEMAS_LIST = rawCinemas.map((c) => ({
  ...c,
  queries: [c.googleQuery || `cartelera ${c.name} ${c.city}`],
  location: `${c.city},${c.province},Spain`
}));

export const CINEMA_CONFIG = Object.fromEntries(CINEMAS_LIST.map((c) => [c.id, c]));

// Top 24 salas flagship de grandes capitales españolas para precalentamiento automático en Cron (2 tandas x 12)
const CRON_FLAGSHIP_IDS = [
  // Madrid (5)
  "madrid--kinepolis-madrid-ciudad-de-la-imagen",
  "madrid--cinesa-proyecciones",
  "madrid--cinesa-principe-pio",
  "madrid--yelmo-cines-ideal",
  "madrid--cines-renoir-plaza-de-espana",
  // Barcelona (5)
  "yelmo-maquinista",
  "cinesa-diagonal",
  "cinesa-diagonal-mar",
  "kinepolis-full-splau",
  "ocine-granollers",
  // Valencia (2)
  "valencia--cines-lys",
  "paterna--kinepolis-valencia",
  // Sevilla (2)
  "sevilla--mk2-cines-nervion-plaza",
  "sevilla--yelmo-cines-premium-lagoh",
  // Málaga (2)
  "malaga--yelmo-cines-vialia-malaga",
  "malaga--yelmo-cines-plaza-mayor",
  // Zaragoza (2)
  "zaragoza--cinesa-puerto-venecia",
  "zaragoza--cines-palafox",
  // Bilbao / Bizkaia (1)
  "bilbao--cinesa-zubiarte",
  // Palma de Mallorca (1)
  "palma-de-mallorca--ocimax-palma-aficine",
  // Alicante (1)
  "alacant-alicante--kinepolis-alicante-plaza-mar-2",
  // Murcia (1)
  "murcia--neocine-thader",
  // A Coruña (1)
  "a-coruna--cinesa-marineda-city",
  // Las Palmas (1)
  "las-palmas-de-gran-canaria--yelmo-cines-las-arenas"
];

export const CRON_WARMUP_CINEMAS = CRON_FLAGSHIP_IDS
  .map((id) => CINEMA_CONFIG[id])
  .filter(Boolean);

export function getPublicCinemasCatalog() {
  return CINEMAS_LIST.map((c) => ({
    id: c.id,
    name: c.name,
    short: c.short,
    city: c.city,
    province: c.province,
    zone: c.zone,
    chain: c.chain,
    lat: c.lat,
    lng: c.lng,
    webUrl: c.webUrl,
    googleQuery: c.googleQuery || `cartelera ${c.name} ${c.city}`
  }));
}
