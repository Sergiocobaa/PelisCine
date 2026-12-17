/**
 * Genera y verifica en vivo el catálogo completo de cines de toda España a partir de Publicine.net.
 * - Descubre todos los cines activos en España.
 * - Extrae nombre oficial, dirección, código postal -> provincia exacta (52 provincias) y coordenadas GPS exactas.
 * - Preserva los 24 IDs y URLs oficiales ya curados de Barcelona y provincia.
 * - Genera:
 *     - apps/worker/src/data/cinemas-spain.json
 *     - apps/web/src/data/cinemas-spain.json
 * Uso: npm run build:catalog
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  FETCH_HEADERS,
  htmlToLines,
  parsePublicineAllDaysHtml,
  readHtmlWithCharset
} from "../apps/worker/src/providers/publicine.js";
import { getTodayKey } from "../apps/worker/src/dateUtils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Mapeo oficial de los 2 primeros dígitos del código postal español a su provincia
const CP_TO_PROVINCE = {
  "01": "Álava",
  "02": "Albacete",
  "03": "Alicante",
  "04": "Almería",
  "05": "Ávila",
  "06": "Badajoz",
  "07": "Illes Balears",
  "08": "Barcelona",
  "09": "Burgos",
  "10": "Cáceres",
  "11": "Cádiz",
  "12": "Castellón",
  "13": "Ciudad Real",
  "14": "Córdoba",
  "15": "A Coruña",
  "16": "Cuenca",
  "17": "Girona",
  "18": "Granada",
  "19": "Guadalajara",
  "20": "Gipuzkoa",
  "21": "Huelva",
  "22": "Huesca",
  "23": "Jaén",
  "24": "León",
  "25": "Lleida",
  "26": "La Rioja",
  "27": "Lugo",
  "28": "Madrid",
  "29": "Málaga",
  "30": "Murcia",
  "31": "Navarra",
  "32": "Ourense",
  "33": "Asturias",
  "34": "Palencia",
  "35": "Las Palmas",
  "36": "Pontevedra",
  "37": "Salamanca",
  "38": "S.C. Tenerife",
  "39": "Cantabria",
  "40": "Segovia",
  "41": "Sevilla",
  "42": "Soria",
  "43": "Tarragona",
  "44": "Teruel",
  "45": "Toledo",
  "46": "Valencia",
  "47": "Valladolid",
  "48": "Bizkaia",
  "49": "Zamora",
  "50": "Zaragoza",
  "51": "Ceuta",
  "52": "Melilla"
};

// Respaldo de coordenadas por capital de provincia solo si falta el mapa embebido en alguna sala
const PROVINCE_FALLBACK_COORDS = {
  "Álava": [42.8467, -2.6716], "Albacete": [38.9943, -1.8585], "Alicante": [38.3452, -0.4810],
  "Almería": [36.8340, -2.4637], "Ávila": [40.6567, -4.6812], "Badajoz": [38.8794, -6.9707],
  "Illes Balears": [39.5696, 2.6502], "Barcelona": [41.3874, 2.1686], "Burgos": [42.3439, -3.6969],
  "Cáceres": [39.4753, -6.3724], "Cádiz": [36.5271, -6.2886], "Castellón": [39.9864, -0.0513],
  "Ciudad Real": [38.9848, -3.9274], "Córdoba": [37.8882, -4.7794], "A Coruña": [43.3623, -8.4115],
  "Cuenca": [40.0704, -2.1374], "Girona": [41.9794, 2.8214], "Granada": [37.1773, -3.5986],
  "Guadalajara": [40.6325, -3.1669], "Gipuzkoa": [43.3183, -1.9812], "Huelva": [37.2614, -6.9447],
  "Huesca": [42.1401, -0.4089], "Jaén": [37.7796, -3.7849], "León": [42.5987, -5.5671],
  "Lleida": [41.6176, 0.6200], "La Rioja": [42.4627, -2.4449], "Lugo": [43.0097, -7.5567],
  "Madrid": [40.4168, -3.7038], "Málaga": [36.7213, -4.4214], "Murcia": [37.9922, -1.1307],
  "Navarra": [42.8125, -1.6458], "Ourense": [42.3358, -7.8639], "Asturias": [43.3619, -5.8494],
  "Palencia": [42.0096, -4.5288], "Las Palmas": [28.1235, -15.4363], "Pontevedra": [42.4310, -8.6444],
  "Salamanca": [40.9701, -5.6635], "S.C. Tenerife": [28.4636, -16.2518], "Cantabria": [43.4623, -3.8099],
  "Segovia": [40.9429, -4.1088], "Sevilla": [37.3891, -5.9845], "Soria": [41.7665, -2.4790],
  "Tarragona": [41.1189, 1.2445], "Teruel": [40.3456, -1.1065], "Toledo": [39.8628, -4.0273],
  "Valencia": [39.4699, -0.3763], "Valladolid": [41.6523, -4.7245], "Bizkaia": [43.2630, -2.9350],
  "Zamora": [41.5035, -5.7468], "Zaragoza": [41.6488, -0.8891], "Ceuta": [35.8894, -5.3213],
  "Melilla": [35.2923, -2.9381]
};

// Preservar IDs y URLs oficiales ya curadas de la Fase 1 (Barcelona y provincia)
const LEGACY_BY_PATH = {
  "cartelera-cine/barcelona/yelmo-westfield-la-maquinista": {
    id: "yelmo-maquinista",
    name: "Yelmo La Maquinista",
    short: "La Maquinista",
    webUrl: "https://cineyelmo.com/es?cinema=westfield-la-maquinista-barcelona",
    cineramaUrl: "https://cinerama.es/cartelera/cine/cinesa-la-maquinista-3d/"
  },
  "cartelera-cine/barcelona/cinesa-diagonal-mar": {
    id: "cinesa-diagonal-mar",
    short: "Diagonal Mar",
    webUrl: "https://www.cinesa.es/cines/diagonal-mar/"
  },
  "cartelera-cine/barcelona/cinesa-diagonal": {
    id: "cinesa-diagonal",
    short: "Diagonal",
    webUrl: "https://www.cinesa.es/cines/diagonal/"
  },
  "cartelera-cine/barcelona/cinesa-som-multiespai-heron-city": {
    id: "cinesa-som-multiespai",
    name: "Cinesa SOM Multiespai",
    short: "SOM Multiespai",
    webUrl: "https://www.cinesa.es/cines/som-multiespai/"
  },
  "cartelera-cine/barcelona/phenomena-experience": {
    id: "phenomena-experience",
    short: "Phenomena",
    webUrl: "https://www.phenomena-experience.com/"
  },
  "cartelera-cine/barcelona/renoir-floridablanca-cines": {
    id: "renoir-floridablanca",
    name: "Renoir Floridablanca",
    short: "Renoir",
    webUrl: "https://www.cinesrenoir.com/cine/renoir-floridablanca/cartelera/"
  },
  "cartelera-cine/granollers/cines-ocine-granollers": {
    id: "ocine-granollers",
    name: "OCINE Granollers",
    short: "OCINE Granollers",
    webUrl: "https://www.ocinegranollers.es/es/cartelera"
  },
  "cartelera-cine/granollers/cine-edison": {
    id: "cinema-edison-granollers",
    name: "Cinema Edison",
    short: "Edison",
    webUrl: "https://cinemaedison.cat/"
  },
  "cartelera-cine/terrassa/cinesa-parc-valles": {
    id: "cinesa-parc-valles",
    short: "Parc Vallès",
    webUrl: "https://www.cinesa.es/cines/parc-valles/"
  },
  "cartelera-cine/terrassa/cine-catalunya": {
    id: "cinema-catalunya-terrassa",
    name: "Cinema Catalunya",
    short: "Catalunya Terrassa",
    webUrl: "https://www.cinemacatalunya.cat/"
  },
  "cartelera-cine/barbera-del-valles/yelmo-cines-baricentro": {
    id: "yelmo-baricentro",
    name: "Yelmo Baricentro",
    short: "Baricentro",
    webUrl: "https://cineyelmo.com/es?cinema=baricentro-barcelona"
  },
  "cartelera-cine/sant-cugat-del-valles/yelmo-cines-sant-cugat": {
    id: "yelmo-sant-cugat",
    name: "Yelmo Sant Cugat",
    short: "Sant Cugat",
    webUrl: "https://cineyelmo.com/es?cinema=sant-cugat-barcelona"
  },
  "cartelera-cine/sabadell/multicines-imperial": {
    id: "cines-imperial-sabadell",
    short: "Imperial Sabadell",
    webUrl: "https://www.cinesimperial.com/"
  },
  "cartelera-cine/sabadell/multicines-eix-macia": {
    id: "eix-macia-sabadell",
    short: "Eix Macià",
    webUrl: "https://www.cineseixmacia.com/"
  },
  "cartelera-cine/badalona/cines-ocine-magic-badalona": {
    id: "ocine-magic-badalona",
    name: "OCINE Màgic Badalona",
    short: "Màgic Badalona",
    webUrl: "https://www.ocinemagic.es/es/cartelera"
  },
  "cartelera-cine/mataro/kinepolis-mataro-parc": {
    id: "kinepolis-mataro-parc",
    short: "Mataró Parc",
    webUrl: "https://kinepolis.es/cines/kinepolis-mataro-parc/"
  },
  "cartelera-cine/arenys-de-mar/cines-ocine-arenys": {
    id: "ocine-arenys",
    name: "OCINE Arenys",
    short: "OCINE Arenys",
    webUrl: "https://www.ocinearenys.es/es/cartelera"
  },
  "cartelera-cine/cornella-de-llobregat/kinepolis-barcelona-full-splau": {
    id: "kinepolis-full-splau",
    name: "Kinépolis Full Splau",
    short: "Full Splau",
    webUrl: "https://kinepolis.es/cines/kinepolis-barcelona-splau/"
  },
  "cartelera-cine/hospitalet-de-llobregat/cinesa-la-farga": {
    id: "cinesa-la-farga",
    short: "La Farga",
    webUrl: "https://www.cinesa.es/cines/la-farga/"
  },
  "cartelera-cine/gava/cinesa-barnasud": {
    id: "cinesa-barnasud",
    short: "Barnasud",
    webUrl: "https://www.cinesa.es/cines/barnasud/"
  },
  "cartelera-cine/castelldefels/yelmo-cines-castelldefels": {
    id: "yelmo-castelldefels",
    name: "Yelmo Castelldefels",
    short: "Castelldefels",
    webUrl: "https://cineyelmo.com/es?cinema=castelldefels-barcelona"
  },
  "cartelera-cine/abrera/yelmo-cines-abrera": {
    id: "yelmo-abrera",
    name: "Yelmo Abrera",
    short: "Abrera",
    webUrl: "https://cineyelmo.com/es?cinema=abrera-barcelona"
  },
  "cartelera-cine/manresa/multicines-bages-centre": {
    id: "bages-centre-manresa",
    short: "Bages Centre",
    webUrl: "https://www.bagescentre.com/"
  },
  "cartelera-cine/vilanova-i-la-geltru/odeon-multicines-vilanova": {
    id: "odeon-vilanova",
    short: "Odeón Vilanova",
    webUrl: "https://www.odeonmulticines.com/"
  }
};

function detectChain(name) {
  const n = name.toLowerCase();
  if (n.includes("cinesa")) return "Cinesa";
  if (n.includes("yelmo")) return "Yelmo";
  if (n.includes("kinépolis") || n.includes("kinepolis")) return "Kinépolis";
  if (n.includes("ocine")) return "OCINE";
  if (n.includes("mk2")) return "mk2";
  if (n.includes("odeón") || n.includes("odeon")) return "Odeón";
  if (n.includes("renoir")) return "Renoir";
  if (n.includes("neocine")) return "Neocine";
  if (n.includes("axion") || n.includes("axión")) return "Axion";
  if (n.includes("aficine")) return "Aficine";
  if (n.includes("abc")) return "ABC";
  if (n.includes("embajadores")) return "Embajadores";
  if (n.includes("victoria")) return "Victoria";
  return "Independiente";
}

function buildShortName(name) {
  let s = name
    .replace(/^Cines\s+Ocine\s+(?:Premium\s+|Urban\s+)?/i, "OCINE ")
    .replace(/^Ocine\s+(?:Premium\s+|Urban\s+)?/i, "OCINE ")
    .replace(/^Yelmo\s+Cines\s+(?:Premium\s+|Luxury\s+)?/i, "Yelmo ")
    .replace(/^Yelmo\s+(?:Premium\s+|Luxury\s+)?/i, "Yelmo ")
    .replace(/^Cinesa\s+(?:Luxe\s+)?/i, "Cinesa ")
    .replace(/^Kin[eé]polis\s+(?:Madrid\s+|Barcelona\s+|Alicante\s+|Almer[ií]a\s+)?/i, "Kinépolis ")
    .replace(/^Ode[oó]n\s+Multicines\s+/i, "Odeón ")
    .replace(/^mk2\s+Cines?\s+/i, "mk2 ")
    .replace(/^Cines\s+Renoir\s+/i, "Renoir ")
    .replace(/^Renoir\s+(.+)\s+Cines$/i, "Renoir $1")
    .trim();
  if (s.length > 24) {
    s = s.replace(/\s*\([^)]+\)\s*/g, " ").trim();
  }
  return s;
}

function titleCaseFromSlug(slug) {
  return slug
    .split("-")
    .map((w) => (["de", "del", "la", "las", "el", "los", "i", "d"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

function inferWebUrl(name, city, chain) {
  const q = encodeURIComponent(`${name} ${city} entradas`);
  switch (chain) {
    case "Cinesa": return "https://www.cinesa.es/cines/";
    case "Yelmo": return "https://cineyelmo.com/es";
    case "Kinépolis": return "https://kinepolis.es/cines/";
    case "OCINE": return "https://www.ocine.es/";
    case "Odeón": return "https://www.odeonmulticines.com/";
    case "Renoir": return "https://www.cinesrenoir.com/";
    case "mk2": return "https://www.mk2cinesur.com/";
    default: return `https://www.google.es/search?q=${q}`;
  }
}

function extractEmbedCoords(html) {
  // Google Maps embed pb=... contiene !2d<lng>!3d<lat>
  const m = html.match(/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/);
  if (!m) return null;
  const lng = Number(Number(m[1]).toFixed(4));
  const lat = Number(Number(m[2]).toFixed(4));
  // Validar rango geográfico de España (Península, Baleares, Canarias, Ceuta, Melilla)
  if (lat >= 27.5 && lat <= 44.0 && lng >= -18.5 && lng <= 4.6) {
    return { lat, lng };
  }
  return null;
}

const todayIso = getTodayKey();
console.log(`\nDescubriendo catálogo nacional de Publicine.net (${todayIso})...`);

const homeRes = await fetch("https://www.publicine.net/", { headers: FETCH_HEADERS });
const homeHtml = await readHtmlWithCharset(homeRes);
const allPaths = [...new Set(homeHtml.match(/cartelera-cine\/[a-z0-9-]+\/[a-z0-9-]+/gi) || [])]
  .map((p) => p.toLowerCase())
  .sort();

console.log(`Encontradas ${allPaths.length} URLs de salas en Publicine.net. Verificando en lotes de 10...\n`);

const rawCinemas = [];
let skippedInactive = 0;
let skippedError = 0;

async function processPath(relPath) {
  const fullUrl = "https://www.publicine.net/" + relPath;
  const [, citySlug, cinemaSlug] = relPath.split("/");
  try {
    const res = await fetch(fullUrl, { headers: FETCH_HEADERS, redirect: "follow" });
    if (!res.ok) {
      skippedError += 1;
      return null;
    }
    const html = await readHtmlWithCharset(res);
    const multi = parsePublicineAllDaysHtml(html, todayIso);
    const days = multi.availableDays || [];
    const todayCount = (multi.byDate[todayIso] || []).length;
    const weekMaxCount = days.reduce((max, d) => Math.max(max, (multi.byDate[d] || []).length), 0);

    // Excluir salas inactivas / sin sesiones en toda la semana
    if (weekMaxCount === 0) {
      skippedInactive += 1;
      return null;
    }

    const lines = htmlToLines(html);
    const salaLineIdx = lines.findIndex((l) => /^-?\s*Sala de cine\s*-\s*/i.test(l));
    let parsedName = "";
    if (salaLineIdx >= 0) {
      parsedName = lines[salaLineIdx].replace(/^-?\s*Sala de cine\s*-\s*/i, "").trim();
    }
    if (!parsedName) {
      parsedName = titleCaseFromSlug(cinemaSlug);
    }

    // Buscar línea de dirección con código postal español (5 dígitos 01000-52999)
    const infoIdx = lines.findIndex((l) => /^M[AÁ]S INFORMACI[OÓ]N$|^M[EÉ]S INFORMACI[OÓ]$/i.test(l));
    const headerSlice = lines.slice(Math.max(0, salaLineIdx), infoIdx > 0 ? infoIdx : Math.max(0, salaLineIdx) + 12);
    const addrLine = headerSlice.find((l) => /\b(0[1-9]|[1-4]\d|5[0-2])\d{3}\b/.test(l)) || "";
    const cpMatch = addrLine.match(/\b((?:0[1-9]|[1-4]\d|5[0-2])\d{3})\b\s*(.*)$/);
    const cp = cpMatch ? cpMatch[1] : "";
    const province = cp ? (CP_TO_PROVINCE[cp.slice(0, 2)] || "España") : "España";

    let city = cpMatch && cpMatch[2]
      ? cpMatch[2].replace(/\s*\([^)]*\)\s*/g, "").replace(/[.,;]+$/g, "").trim()
      : titleCaseFromSlug(citySlug);
    if (!city || city.length < 2 || /\d/.test(city)) {
      city = titleCaseFromSlug(citySlug);
    }

    const legacy = LEGACY_BY_PATH[relPath] || {};
    const name = legacy.name || parsedName;
    const short = legacy.short || buildShortName(name);
    const chain = detectChain(name);
    const coords = extractEmbedCoords(html);
    const fallback = PROVINCE_FALLBACK_COORDS[province] || [40.4168, -3.7038];

    return {
      id: legacy.id || `${citySlug}--${cinemaSlug}`,
      name,
      short,
      city,
      province,
      zone: province,
      chain,
      lat: coords ? coords.lat : fallback[0],
      lng: coords ? coords.lng : fallback[1],
      webUrl: legacy.webUrl || inferWebUrl(name, city, chain),
      publicineUrl: fullUrl,
      ...(legacy.cineramaUrl ? { cineramaUrl: legacy.cineramaUrl } : {}),
      googleQuery: `cartelera ${name} ${city}`,
      _todayCount: todayCount,
      _weekMaxCount: weekMaxCount,
      _hasExactCoords: Boolean(coords)
    };
  } catch {
    skippedError += 1;
    return null;
  }
}

const BATCH = 10;
for (let i = 0; i < allPaths.length; i += BATCH) {
  const slice = allPaths.slice(i, i + BATCH);
  const done = await Promise.all(slice.map(processPath));
  done.filter(Boolean).forEach((c) => rawCinemas.push(c));
  process.stdout.write(`\rProcesados ${Math.min(i + BATCH, allPaths.length)}/${allPaths.length} (activos: ${rawCinemas.length})...`);
}
console.log("\n");

// Evitar IDs duplicados y ordenar por provincia y nombre
const seenIds = new Set();
const deduped = [];
for (const c of rawCinemas) {
  let id = c.id;
  if (seenIds.has(id)) id = `${id}-2`;
  seenIds.add(id);
  deduped.push({ ...c, id });
}

deduped.sort((a, b) => {
  const p = a.province.localeCompare(b.province, "es");
  if (p !== 0) return p;
  return a.name.localeCompare(b.name, "es");
});

const exactCoordsCount = deduped.filter((c) => c._hasExactCoords).length;
const provincesCount = new Set(deduped.map((c) => c.province)).size;

// Construir ficheros limpios para Worker y Web
const workerData = deduped.map(({ _todayCount, _weekMaxCount, _hasExactCoords, ...c }) => c);
const webData = workerData.map(({ publicineUrl, cineramaUrl, ...pub }) => pub);

const workerOut = path.join(ROOT, "apps", "worker", "src", "data", "cinemas-spain.json");
const webOut = path.join(ROOT, "apps", "web", "src", "data", "cinemas-spain.json");
fs.mkdirSync(path.dirname(workerOut), { recursive: true });
fs.mkdirSync(path.dirname(webOut), { recursive: true });
fs.writeFileSync(workerOut, JSON.stringify(workerData, null, 2) + "\n", "utf8");
fs.writeFileSync(webOut, JSON.stringify(webData) + "\n", "utf8");

console.log(`Catálogo España generado con éxito:`);
console.log(`- Salas activas verificadas: ${workerData.length} (inactivas excluidas: ${skippedInactive}, errores HTTP: ${skippedError})`);
console.log(`- Provincias cubiertas: ${provincesCount}`);
console.log(`- Coordenadas GPS exactas de sala: ${exactCoordsCount}/${workerData.length}`);
console.log(`- Worker JSON: ${workerOut} (${(fs.statSync(workerOut).size / 1024).toFixed(1)} KB)`);
console.log(`- Web JSON:    ${webOut} (${(fs.statSync(webOut).size / 1024).toFixed(1)} KB)`);

// Mostrar Top 10 provincias por número de cines
const byProv = new Map();
workerData.forEach((c) => byProv.set(c.province, (byProv.get(c.province) || 0) + 1));
const topProvs = [...byProv.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log("\nTop provincias:");
topProvs.forEach(([prov, n]) => console.log(`  ${prov.padEnd(18, " ")} ${n} cines`));
