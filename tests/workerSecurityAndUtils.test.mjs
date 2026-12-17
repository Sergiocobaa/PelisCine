import test from "node:test";
import assert from "node:assert/strict";

import {
  buildCorsHeaders,
  isAuthorizedAdminRefresh,
  isOriginAllowed
} from "../apps/worker/src/security.js";
import { CINEMAS_LIST, CRON_WARMUP_CINEMAS } from "../apps/worker/src/cinemas.js";
import { MAX_SUBREQUESTS_PER_CRON, planCronWave } from "../apps/worker/src/cronPlan.js";
import {
  filterTimesList,
  isPastShowtime,
  matchesTimeSlot
} from "../apps/web/src/timeUtils.js";
import {
  buildWhatsAppPlanText,
  getFilmAffinityUrl,
  getLetterboxdUrl
} from "../apps/web/src/share.js";

test("CORS restringe orígenes según ALLOWED_ORIGINS y soporta previews con comodín", () => {
  const env = {
    ALLOWED_ORIGINS: "https://cartelera.es,https://*.cartelera-express.pages.dev"
  };

  const reqProd = new Request("https://api.test/api/health", {
    headers: { Origin: "https://cartelera.es" }
  });
  assert.equal(isOriginAllowed(reqProd, env), true);
  assert.equal(buildCorsHeaders(reqProd, env)["Access-Control-Allow-Origin"], "https://cartelera.es");

  const reqPreview = new Request("https://api.test/api/health", {
    headers: { Origin: "https://abc123.cartelera-express.pages.dev" }
  });
  assert.equal(isOriginAllowed(reqPreview, env), true);

  const reqEvil = new Request("https://api.test/api/health", {
    headers: { Origin: "https://evil-site.example" }
  });
  assert.equal(isOriginAllowed(reqEvil, env), false);
  assert.equal(buildCorsHeaders(reqEvil, env)["Access-Control-Allow-Origin"], undefined);
});

test("isAuthorizedAdminRefresh protege refresh=1 con ADMIN_REFRESH_TOKEN", async () => {
  const env = { ADMIN_REFRESH_TOKEN: "super-secret-admin-token-2026" };

  const reqNoToken = new Request("https://api.test/api/movies?refresh=1");
  assert.equal(await isAuthorizedAdminRefresh(reqNoToken, env), false);

  const reqWrong = new Request("https://api.test/api/movies?refresh=1", {
    headers: { "X-Admin-Token": "wrong-token" }
  });
  assert.equal(await isAuthorizedAdminRefresh(reqWrong, env), false);

  const reqOkHeader = new Request("https://api.test/api/movies?refresh=1", {
    headers: { "X-Admin-Token": "super-secret-admin-token-2026" }
  });
  assert.equal(await isAuthorizedAdminRefresh(reqOkHeader, env), true);

  const reqOkBearer = new Request("https://api.test/api/movies?refresh=1", {
    headers: { Authorization: "Bearer super-secret-admin-token-2026" }
  });
  assert.equal(await isAuthorizedAdminRefresh(reqOkBearer, env), true);
});

test("Filtros de franja horaria (Tarde 16–19h, Noche 20h+) y pases pasados", () => {
  assert.equal(matchesTimeSlot("16:00", "afternoon"), true);
  assert.equal(matchesTimeSlot("19:45", "afternoon"), true);
  assert.equal(matchesTimeSlot("20:00", "afternoon"), false);

  assert.equal(matchesTimeSlot("19:55", "night"), false);
  assert.equal(matchesTimeSlot("20:00", "night"), true);
  assert.equal(matchesTimeSlot("00:15", "night"), true);

  // 2026-12-17 19:00 Europe/Madrid (UTC+1 -> 18:00Z)
  const fakeNow = new Date("2026-12-17T18:00:00Z");
  assert.equal(isPastShowtime("18:30", "2026-12-17", fakeNow), true);
  assert.equal(isPastShowtime("19:30", "2026-12-17", fakeNow), false);
  assert.equal(isPastShowtime("18:30", "2026-12-18", fakeNow), false);

  const filtered = filterTimesList(["16:00", "18:30", "19:30", "21:00"], {
    timeSlot: "afternoon",
    hidePast: true,
    dateIso: "2026-12-17",
    now: fakeNow
  });
  assert.deepEqual(filtered, ["19:30"]);
});

test("Compartir plan por WhatsApp y enlaces rápidos a Letterboxd / FilmAffinity", () => {
  const singleText = buildWhatsAppPlanText({
    title: "Dune: Parte Tres",
    dayPhrase: "hoy",
    singleSession: { cinemaName: "Yelmo La Maquinista", format: "VOSE", time: "20:15" },
    pageUrl: "https://cartelera-express.pages.dev"
  });
  assert.match(singleText, /\*Dune: Parte Tres\*/);
  assert.match(singleText, /Yelmo La Maquinista · 20:15 \(VOSE\)/);

  assert.equal(
    getLetterboxdUrl("Dune: Parte Tres (IMAX)", "Dune: Part Three", "2026"),
    "https://letterboxd.com/search/Dune%3A%20Part%20Three%202026/"
  );
  assert.equal(
    getFilmAffinityUrl("Dune: Parte Tres (VOSE)", "2026"),
    "https://www.filmaffinity.com/es/search.php?stext=Dune%3A%20Parte%20Tres%202026"
  );
});

test("Catálogo nacional (284 salas) y Cron Top 24 en 2 tandas siempre <= 40 subpeticiones", () => {
  assert.ok(CINEMAS_LIST.length >= 250, `Esperado >= 250 salas en España, recibidas ${CINEMAS_LIST.length}`);
  assert.equal(CRON_WARMUP_CINEMAS.length, 24);
  for (const c of CINEMAS_LIST) {
    assert.ok(c.id && c.name && c.city && c.province && c.province !== "España", `Cine mal formado: ${c.id}`);
    assert.ok(typeof c.lat === "number" && typeof c.lng === "number", `Sin coords: ${c.id}`);
    assert.match(c.publicineUrl, /^https:\/\/www\.publicine\.net\/cartelera-cine\//);
  }

  // 2026-12-17 07:00 CET = 06:00Z, 07:05 CET = 06:05Z
  const wave1 = planCronWave({
    cron: "0 5,6,11,12 * * *",
    now: new Date("2026-12-17T06:00:00Z"),
    cinemas: CRON_WARMUP_CINEMAS
  });
  const wave2 = planCronWave({
    cron: "5 5,6,11,12 * * *",
    now: new Date("2026-12-17T06:05:00Z"),
    cinemas: CRON_WARMUP_CINEMAS
  });
  const skippedDst = planCronWave({
    cron: "0 5,6,11,12 * * *",
    now: new Date("2026-12-17T05:00:00Z"),
    cinemas: CRON_WARMUP_CINEMAS
  });

  assert.equal(wave1.shouldRun, true);
  assert.equal(wave1.wave, 1);
  assert.equal(wave1.warmMovies, true);
  assert.ok(wave1.worstCaseSubrequests <= MAX_SUBREQUESTS_PER_CRON, `Wave 1 worst-case=${wave1.worstCaseSubrequests}`);

  assert.equal(wave2.shouldRun, true);
  assert.equal(wave2.wave, 2);
  assert.equal(wave2.warmMovies, false);
  assert.ok(wave2.worstCaseSubrequests <= MAX_SUBREQUESTS_PER_CRON, `Wave 2 worst-case=${wave2.worstCaseSubrequests}`);

  assert.equal(skippedDst.shouldRun, false);

  const ids1 = wave1.cinemas.map((c) => c.id);
  const ids2 = wave2.cinemas.map((c) => c.id);
  assert.equal(ids1.length + ids2.length, CRON_WARMUP_CINEMAS.length);
  assert.equal(new Set([...ids1, ...ids2]).size, CRON_WARMUP_CINEMAS.length);
});
