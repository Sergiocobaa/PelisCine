/**
 * Script de verificación real de todas las URLs de Publicine en apps/worker/src/cinemas.js.
 * Comprueba estado HTTP, películas hoy y total de días de la semana parseados en una sola petición.
 * Uso: npm run check:cinemas
 */

import { CINEMAS_LIST } from "../apps/worker/src/cinemas.js";
import {
  FETCH_HEADERS,
  parsePublicineAllDaysHtml,
  parsePublicineHtml,
  readHtmlWithCharset
} from "../apps/worker/src/providers/publicine.js";
import { getTodayKey } from "../apps/worker/src/dateUtils.js";

const todayIso = getTodayKey();
console.log(`\nComprobando ${CINEMAS_LIST.length} cines en Publicine.net para hoy (${todayIso})...\n`);

const results = [];

async function checkCinema(cinema) {
  const started = Date.now();
  try {
    const res = await fetch(cinema.publicineUrl, {
      headers: FETCH_HEADERS,
      redirect: "follow"
    });
    const html = res.ok ? await readHtmlWithCharset(res) : "";
    const multi = html ? parsePublicineAllDaysHtml(html, todayIso) : { byDate: {}, availableDays: [] };
    const todayMovies = html ? parsePublicineHtml(html, todayIso, todayIso) : [];
    const totalWeekMovies = multi.availableDays.reduce((max, d) => Math.max(max, (multi.byDate[d] || []).length), todayMovies.length);
    const ms = Date.now() - started;

    return {
      id: cinema.id,
      name: cinema.name,
      city: cinema.city,
      url: cinema.publicineUrl,
      status: res.status,
      todayCount: todayMovies.length,
      weekMaxCount: totalWeekMovies,
      daysCount: multi.availableDays.length,
      ms,
      error: null
    };
  } catch (err) {
    return {
      id: cinema.id,
      name: cinema.name,
      city: cinema.city,
      url: cinema.publicineUrl,
      status: 0,
      todayCount: 0,
      weekMaxCount: 0,
      daysCount: 0,
      ms: Date.now() - started,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

for (let i = 0; i < CINEMAS_LIST.length; i += 4) {
  const batch = CINEMAS_LIST.slice(i, i + 4);
  const batchResults = await Promise.all(batch.map(checkCinema));
  for (const r of batchResults) {
    results.push(r);
    const ok = r.status >= 200 && r.status < 300 && r.todayCount > 0;
    const warnOnlyWeek = !ok && r.status >= 200 && r.status < 300 && r.weekMaxCount > 0;
    const icon = ok ? "OK  " : (warnOnlyWeek ? "WARN" : "FAIL");
    const extra = r.error
      ? `ERR: ${r.error}`
      : `hoy=${r.todayCount} semMax=${r.weekMaxCount} días=${r.daysCount} (${r.ms}ms)`;
    console.log(`[${icon}] ${String(r.status).padStart(3, " ")} | ${r.id.padEnd(26, " ")} | ${extra}`);
    if (!ok) {
      console.log(`       URL: ${r.url}`);
    }
  }
}

const okList = results.filter((r) => r.status >= 200 && r.status < 300 && r.todayCount > 0);
const failList = results.filter((r) => !(r.status >= 200 && r.status < 300 && r.todayCount > 0));

console.log(`\nResumen: ${okList.length}/${results.length} cines con sesiones hoy, ${failList.length} con fallo o 0 hoy.\n`);

if (failList.length > 0) {
  process.exitCode = 1;
}
