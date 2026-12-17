import { addDaysIso } from "../dateUtils.js";

export const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "es-ES,es;q=0.9,ca;q=0.8"
};

export async function readHtmlWithCharset(res) {
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  const buf = await res.arrayBuffer();
  if (ct.includes("iso-8859-1") || ct.includes("windows-1252")) {
    return new TextDecoder("windows-1252").decode(buf);
  }
  // Publicine declara charset=iso-8859-1 en <meta> aunque la cabecera HTTP sea solo "text/html"
  const headProbe = new TextDecoder("latin1").decode(buf.slice(0, 2048)).toLowerCase();
  if (/charset\s*=\s*["']?\s*(?:iso-8859-1|windows-1252|latin1)/i.test(headProbe)) {
    return new TextDecoder("windows-1252").decode(buf);
  }
  return new TextDecoder("utf-8").decode(buf);
}

export function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&aacute;/g, "á").replace(/&Aacute;/g, "Á")
    .replace(/&eacute;/g, "é").replace(/&Eacute;/g, "É")
    .replace(/&iacute;/g, "í").replace(/&Iacute;/g, "Í")
    .replace(/&oacute;/g, "ó").replace(/&Oacute;/g, "Ó")
    .replace(/&uacute;/g, "ú").replace(/&Uacute;/g, "Ú")
    .replace(/&agrave;/g, "à").replace(/&Agrave;/g, "À")
    .replace(/&egrave;/g, "è").replace(/&Egrave;/g, "È")
    .replace(/&ograve;/g, "ò").replace(/&Ograve;/g, "Ò")
    .replace(/&ntilde;/g, "ñ").replace(/&Ntilde;/g, "Ñ")
    .replace(/&uuml;/g, "ü").replace(/&Uuml;/g, "Ü")
    .replace(/&ccedil;/g, "ç").replace(/&Ccedil;/g, "Ç")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

export function htmlToLines(html) {
  const cleaned = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "\n")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "\n")
    .replace(/<(?:br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/?(?:p|div|li|ul|ol|tr|td|th|h[1-6]|section|article|header|footer|a|span|strong|em|b|i|small)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(cleaned)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function normalizeFormatLabel(raw) {
  const u = String(raw || "").trim().toUpperCase();
  if (!u || u === "DIGITAL" || u === "ESTÁNDAR" || u === "ESTANDAR") return "Digital";
  if (/^V\.?O\.?S\.?E\.?$|^VOS$|^V\.?O\.?S\.?C\.?$/.test(u)) return "VOSE";
  if (/^CATAL[AÀ]$/.test(u)) return "Català";
  return raw.trim();
}

export function extractPublicineDayUrls(html, baseUrl, todayIso) {
  const monthsEs = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const monthsCa = ["gen", "feb", "mar", "abr", "mai", "jun", "jul", "ago", "set", "oct", "nov", "des"];
  const candidates = [];
  for (let offset = 0; offset < 10; offset++) {
    const iso = addDaysIso(todayIso, offset);
    const [y, m, d] = iso.split("-");
    const mIdx = Number(m) - 1;
    candidates.push({
      iso,
      offset,
      y,
      m,
      d,
      dayNum: String(Number(d)),
      mEs: monthsEs[mIdx],
      mCa: monthsCa[mIdx]
    });
  }

  const dayUrls = {};
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRe.exec(html)) !== null) {
    const attrs = match[1] || "";
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    const dataUrlMatch = attrs.match(/\bdata-(?:href|url)\s*=\s*["']([^"']+)["']/i);
    const rawHref = (dataUrlMatch && dataUrlMatch[1]) || (hrefMatch && hrefMatch[1]) || "";
    if (!rawHref || /^javascript:/i.test(rawHref)) continue;

    const innerText = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, " "))
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    for (const c of candidates) {
      if (dayUrls[c.iso]) continue;
      const hrefHasIso =
        rawHref.includes(c.iso) ||
        rawHref.includes(c.d + "-" + c.m + "-" + c.y) ||
        rawHref.includes(c.y + c.m + c.d) ||
        rawHref.includes(c.d + "/" + c.m + "/" + c.y);
      const hasDayWord = new RegExp("(^|\\D)0?" + c.dayNum + "(\\D|$)").test(innerText);
      const hasMonthWord = innerText.includes(c.mEs) || innerText.includes(c.mCa);
      const hasRelWord =
        (c.offset === 0 && /\b(?:hoy|avui)\b/.test(innerText)) ||
        (c.offset === 1 && /\b(?:manana|dema)\b/.test(innerText));

      if (hrefHasIso || (hasDayWord && (hasMonthWord || hasRelWord))) {
        try {
          dayUrls[c.iso] = rawHref.startsWith("#") ? rawHref : new URL(rawHref, baseUrl).toString();
        } catch {
          // Ignorar URLs malformadas
        }
        break;
      }
    }
  }
  return dayUrls;
}

const TIME_ONLY_RE = /^([01]?\d|2[0-3])[.:]([0-5]\d)$/;
const TIME_WITH_FMT_RE = /^([01]?\d|2[0-3])[.:]([0-5]\d)\s+(.+)$/;
const FMT_RE = /^(DIGITAL|VOSE|V\.?O\.?S\.?E\.?|V\.?O\.?S\.?C\.?|VOS|VO|CATAL[AÀ]|ATMOS|DOLBY.*|IMAX|ICE|ISENSE|3D|2D|4DE|4DX|SCREENX|LASER|L[AÁ]SER|PREMIUM|VIP|JUNIOR|MACRO\s*XE|SUBTITULAD.*|EST[AÁ]NDAR|D-BOX|DBOX|SALA\s+.*|LUXE)$/i;
const DAY_DDMM_RE = /^(\d{1,2})\/(\d{1,2})$/;
const DAY_NAME_RE = /^(?:hoy|avui|ma[nñ]ana|dem[aà]|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge)$/i;
const INFO_MARKER_RE = /^M[AÁ]S INFORMACI[OÓ]N$|^M[EÉ]S INFORMACI[OÓ]$/i;

function resolveDdMmToIso(dd, mm, todayIso) {
  const day = String(Number(dd)).padStart(2, "0");
  const month = String(Number(mm)).padStart(2, "0");
  if (todayIso && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    // Buscar coincidencia exacta dentro de la ventana [-2, +14] días alrededor de hoy (maneja cambio de año)
    for (let offset = -2; offset <= 14; offset++) {
      const cand = addDaysIso(todayIso, offset);
      if (cand.slice(5) === `${month}-${day}`) return cand;
    }
    const baseYear = Number(todayIso.slice(0, 4));
    return `${baseYear}-${month}-${day}`;
  }
  return `${new Date().getUTCFullYear()}-${month}-${day}`;
}

/**
 * Parser principal para el formato multi-día actual de Publicine.net,
 * donde cada bloque empieza con "MÁS INFORMACIÓN", seguido del título,
 * metadatos y todos los días de la semana ("Hoy", "17/12", "15.45", "DIGITAL"...).
 */
export function parsePublicineAllDaysHtml(html, todayIso = "") {
  const lines = htmlToLines(html);
  const startIdx = lines.findIndex((l) => /Horarios actualizados|Horaris actualitzats/i.test(l));
  let body = startIdx >= 0 ? lines.slice(startIdx + 1) : lines;
  const endIdx = body.findIndex((l) => /Horarios y programaci|Horaris i programaci|Copyright/i.test(l));
  if (endIdx >= 0) body = body.slice(0, endIdx);

  const infoIndices = [];
  body.forEach((l, i) => {
    if (INFO_MARKER_RE.test(l)) infoIndices.push(i);
  });
  if (!infoIndices.length) return { byDate: {}, availableDays: [] };

  const byDate = {};

  for (let k = 0; k < infoIndices.length; k++) {
    const infoPos = infoIndices[k];
    const nextInfoPos = k + 1 < infoIndices.length ? infoIndices[k + 1] : body.length;
    const block = body.slice(infoPos + 1, nextInfoPos);
    if (block.length < 3) continue;

    // Comprobar si este bloque sigue la estructura nueva multi-día (contiene fechas DD/MM después de MÁS INFORMACIÓN)
    const firstDateIdx = block.findIndex((l) => DAY_DDMM_RE.test(l));
    if (firstDateIdx < 0) continue;

    const title = block[0] || "";
    if (!title || TIME_ONLY_RE.test(title) || DAY_NAME_RE.test(title) || DAY_DDMM_RE.test(title)) {
      continue;
    }

    let currentDateIso = "";
    const dateFmtMaps = new Map();

    for (let i = firstDateIdx; i < block.length; i++) {
      const cur = block[i];
      const mDate = cur.match(DAY_DDMM_RE);
      if (mDate) {
        currentDateIso = resolveDdMmToIso(mDate[1], mDate[2], todayIso);
        if (!dateFmtMaps.has(currentDateIso)) dateFmtMaps.set(currentDateIso, new Map());
        continue;
      }
      if (DAY_NAME_RE.test(cur)) continue;
      if (!currentDateIso) continue;

      const mOnly = cur.match(TIME_ONLY_RE);
      const mPair = !mOnly ? cur.match(TIME_WITH_FMT_RE) : null;

      if (mOnly) {
        const hhmm = mOnly[1].padStart(2, "0") + ":" + mOnly[2];
        let fmt = "Digital";
        if (i + 1 < block.length && FMT_RE.test(block[i + 1])) {
          fmt = normalizeFormatLabel(block[i + 1]);
          i += 1;
        }
        const fMap = dateFmtMaps.get(currentDateIso);
        if (!fMap.has(fmt)) fMap.set(fmt, []);
        if (!fMap.get(fmt).includes(hhmm)) fMap.get(fmt).push(hhmm);
      } else if (mPair && FMT_RE.test(mPair[3])) {
        const hhmm = mPair[1].padStart(2, "0") + ":" + mPair[2];
        const fmt = normalizeFormatLabel(mPair[3]);
        const fMap = dateFmtMaps.get(currentDateIso);
        if (!fMap.has(fmt)) fMap.set(fmt, []);
        if (!fMap.get(fmt).includes(hhmm)) fMap.get(fmt).push(hhmm);
      }
    }

    for (const [dateIso, fMap] of dateFmtMaps.entries()) {
      const showings = Array.from(fMap.entries()).map(([format, times]) => ({ format, times }));
      if (showings.length === 0) continue;
      if (!byDate[dateIso]) byDate[dateIso] = [];
      byDate[dateIso].push({ title, showings });
    }
  }

  const availableDays = Object.keys(byDate).sort();
  return { byDate, availableDays };
}

/**
 * Parsea Publicine para una fecha concreta:
 * 1) Intenta primero la estructura multi-día actual (7 días en una página).
 * 2) Si el HTML no contiene marcadores DD/MM, usa el parser clásico (título antes de MÁS INFORMACIÓN).
 */
export function parsePublicineHtml(html, targetDateIso = "", todayIso = "") {
  const multi = parsePublicineAllDaysHtml(html, todayIso || targetDateIso);
  if (multi.availableDays.length > 0) {
    if (targetDateIso && multi.byDate[targetDateIso]) {
      return multi.byDate[targetDateIso];
    }
    if (!targetDateIso) {
      const firstDay = multi.availableDays[0];
      return multi.byDate[firstDay] || [];
    }
    return [];
  }

  // Fallback clásico (HTML de un solo día con el título antes de MÁS INFORMACIÓN)
  const lines = htmlToLines(html);
  const startIdx = lines.findIndex((l) => /Horarios actualizados|Horaris actualitzats/i.test(l));
  let body = startIdx >= 0 ? lines.slice(startIdx + 1) : lines;
  const endIdx = body.findIndex((l) => /Horarios y programaci|Horaris i programaci|Copyright/i.test(l));
  if (endIdx >= 0) body = body.slice(0, endIdx);

  const infoIndices = [];
  body.forEach((l, i) => {
    if (INFO_MARKER_RE.test(l)) infoIndices.push(i);
  });
  if (!infoIndices.length) return [];

  const skipMetaRe = /^(catal[aà]|vose|vos|estreno|reestreno|nuevo|3d|imax|atmos|digital|cat|esp|castellano|hoy|ma[nñ]ana|lun|mar|mi[eé]|jue|vie|s[aá]b|dom|\d{1,2}|\d+\s*min\.?|ene\.?|feb\.?|abr\.?|may\.?|jun\.?|jul\.?|ago\.?|sep\.?|oct\.?|nov\.?|dic\.?)$/i;

  const movies = [];
  let prevMovieEnd = 0;

  for (let k = 0; k < infoIndices.length; k++) {
    const infoPos = infoIndices[k];
    const nextInfoPos = k + 1 < infoIndices.length ? infoIndices[k + 1] : body.length;
    const metaSlice = body.slice(prevMovieEnd, infoPos);
    const title = metaSlice.find((l) => l.length >= 2 && !skipMetaRe.test(l) && !TIME_ONLY_RE.test(l)) || "";

    const fmtMap = new Map();
    let i = infoPos + 1;
    while (i < nextInfoPos) {
      const cur = body[i];
      const mOnly = cur.match(TIME_ONLY_RE);
      const mPair = !mOnly ? cur.match(TIME_WITH_FMT_RE) : null;
      if (mOnly) {
        const hhmm = mOnly[1].padStart(2, "0") + ":" + mOnly[2];
        let fmt = "Digital";
        if (i + 1 < nextInfoPos && FMT_RE.test(body[i + 1])) {
          fmt = normalizeFormatLabel(body[i + 1]);
          i += 2;
        } else {
          i += 1;
        }
        if (!fmtMap.has(fmt)) fmtMap.set(fmt, []);
        if (!fmtMap.get(fmt).includes(hhmm)) fmtMap.get(fmt).push(hhmm);
      } else if (mPair && FMT_RE.test(mPair[3])) {
        const hhmm = mPair[1].padStart(2, "0") + ":" + mPair[2];
        const fmt = normalizeFormatLabel(mPair[3]);
        if (!fmtMap.has(fmt)) fmtMap.set(fmt, []);
        if (!fmtMap.get(fmt).includes(hhmm)) fmtMap.get(fmt).push(hhmm);
        i += 1;
      } else if (FMT_RE.test(cur)) {
        i += 1;
      } else {
        break;
      }
    }
    prevMovieEnd = i;

    const showings = Array.from(fmtMap.entries()).map(([format, times]) => ({ format, times }));
    if (title && showings.length > 0) {
      movies.push({ title, showings });
    }
  }
  return movies;
}

export async function fetchPublicineShowtimes(cinema, targetDate, todayIso) {
  const attempts = [];
  let movies = [];
  let availableDays = [];
  let byDate = {};
  let subrequests = 0;

  if (!cinema.publicineUrl) {
    return { movies, availableDays, byDate, attempts, subrequests };
  }

  try {
    subrequests += 1;
    const baseRes = await fetch(cinema.publicineUrl, { headers: FETCH_HEADERS });
    const baseHtml = baseRes.ok ? await readHtmlWithCharset(baseRes) : "";

    // 1. Intentar extracción multi-día completa con 1 sola petición HTTP
    const multi = baseHtml ? parsePublicineAllDaysHtml(baseHtml, todayIso) : { byDate: {}, availableDays: [] };
    if (multi.availableDays.length > 0) {
      byDate = multi.byDate;
      availableDays = multi.availableDays;
      movies = byDate[targetDate] || [];
      attempts.push({
        provider: "publicine",
        mode: "multi-day",
        date: targetDate,
        status: baseRes.status,
        count: movies.length,
        discoveredDays: availableDays
      });
      return { movies, availableDays, byDate, attempts, subrequests };
    }

    // 2. Respaldo si alguna sala devuelve páginas separadas por día
    const dayUrls = baseHtml ? extractPublicineDayUrls(baseHtml, cinema.publicineUrl, todayIso) : {};
    availableDays = Object.keys(dayUrls).sort();

    if (targetDate === todayIso) {
      const parsed = baseHtml ? parsePublicineHtml(baseHtml, targetDate, todayIso) : [];
      attempts.push({
        provider: "publicine",
        mode: "single-day",
        date: targetDate,
        status: baseRes.status,
        count: parsed.length,
        discoveredDays: availableDays
      });
      if (parsed.length > 0) {
        movies = parsed;
        byDate[targetDate] = parsed;
      }
    } else if (dayUrls[targetDate]) {
      const targetUrl = dayUrls[targetDate];
      let dayHtml = "";
      let dayStatus = 200;
      if (targetUrl.startsWith("#")) {
        const frag = targetUrl.slice(1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const mSec = baseHtml.match(new RegExp("id=[\"']" + frag + "[\"'][\\s\\S]{0,60000}", "i"));
        dayHtml = mSec ? mSec[0] : "";
      } else {
        subrequests += 1;
        const dayRes = await fetch(targetUrl, { headers: FETCH_HEADERS });
        dayStatus = dayRes.status;
        dayHtml = dayRes.ok ? await readHtmlWithCharset(dayRes) : "";
      }
      const parsed = dayHtml ? parsePublicineHtml(dayHtml, targetDate, todayIso) : [];
      attempts.push({
        provider: "publicine",
        mode: "single-day",
        date: targetDate,
        url: targetUrl,
        status: dayStatus,
        count: parsed.length,
        discoveredDays: availableDays
      });
      if (parsed.length > 0) {
        movies = parsed;
        byDate[targetDate] = parsed;
      }
    } else {
      attempts.push({
        provider: "publicine",
        date: targetDate,
        note: "Día no publicado en Publicine aún",
        discoveredDays: availableDays
      });
    }
  } catch (err) {
    attempts.push({
      provider: "publicine",
      date: targetDate,
      error: err instanceof Error ? err.message : String(err)
    });
  }

  return { movies, availableDays, byDate, attempts, subrequests };
}
