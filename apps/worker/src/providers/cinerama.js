import { diffDaysIso } from "../dateUtils.js";
import { FETCH_HEADERS, decodeHtmlEntities, readHtmlWithCharset } from "./publicine.js";

export function parseCineramaHtml(html, targetDateIso, todayIso) {
  const text = decodeHtmlEntities(String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
  const sections = text.split(/(?=\b\d+\s+pel[ií]culas\s+(?:hoy|ma[nñ]ana|el\s+))/i);
  const offset = diffDaysIso(todayIso, targetDateIso);
  const dayNum = String(Number(targetDateIso.slice(8, 10)));

  const targetSections = sections.filter((sec) => {
    const head = sec.slice(0, 90).toLowerCase();
    if (offset === 0) return /\bhoy\b/.test(head);
    if (offset === 1) return /\bma[nñ]ana\b/.test(head);
    return new RegExp("\\bel\\s+[a-záéíóúñ]+\\s+0?" + dayNum + "\\b").test(head);
  });

  const listToScan = targetSections.length ? targetSections : (offset === 0 ? sections : []);
  const sessionRe = /Entradas para\s+(.+?)\s+a las\s+([01]?\d|2[0-3]):([0-5]\d)([^()]{0,90})\(/gi;

  for (const sec of listToScan) {
    const map = new Map();
    let m;
    while ((m = sessionRe.exec(sec)) !== null) {
      const title = m[1].trim();
      const hhmm = m[2].padStart(2, "0") + ":" + m[3];
      const extra = m[4] || "";
      let fmt = "Digital";
      if (/versi[oó]n original|vose/i.test(extra)) fmt = "VOSE";
      else if (/dolby\s*atmos/i.test(extra)) fmt = "ATMOS";
      else if (/4d/i.test(extra)) fmt = "4DE";
      else if (/3d/i.test(extra)) fmt = "3D";
      if (!map.has(title)) map.set(title, new Map());
      const fMap = map.get(title);
      if (!fMap.has(fmt)) fMap.set(fmt, []);
      if (!fMap.get(fmt).includes(hhmm)) fMap.get(fmt).push(hhmm);
    }
    if (map.size > 0) {
      return Array.from(map.entries()).map(([title, fMap]) => ({
        title,
        showings: Array.from(fMap.entries()).map(([format, times]) => ({ format, times }))
      }));
    }
  }
  return [];
}

export async function fetchCineramaShowtimes(cinema, targetDate, todayIso) {
  const attempts = [];
  let movies = [];

  if (!cinema.cineramaUrl) {
    return { movies, attempts };
  }

  try {
    const res = await fetch(cinema.cineramaUrl, { headers: FETCH_HEADERS });
    const html = res.ok ? await readHtmlWithCharset(res) : "";
    const parsed = html ? parseCineramaHtml(html, targetDate, todayIso) : [];
    attempts.push({ provider: "cinerama", date: targetDate, status: res.status, count: parsed.length });
    if (parsed.length > 0) movies = parsed;
  } catch (err) {
    attempts.push({
      provider: "cinerama",
      date: targetDate,
      error: err instanceof Error ? err.message : String(err)
    });
  }

  return { movies, attempts };
}
