/**
 * Cloudflare Worker Backend v5.1-public para Cartelera Express.
 * - Endpoints HTTP: /api/health, /api/cinemas, /api/movies, /api/search, /api/trailer, /api/showtimes
 * - Seguridad: CORS restringido por ALLOWED_ORIGINS y refresh=1 protegido por ADMIN_REFRESH_TOKEN (timing-safe).
 * - Multi-día eficiente: 1 solo fetch() a Publicine parsea y cachea en KV los 7 días de esa sala.
 * - Cron Trigger scheduled(): dividido en 2 tandas (minuto :00 y :05 a las 07:00 y 13:00 Europe/Madrid)
 *   con presupuesto máximo estricto de 40 fetch() por ejecución (Cloudflare Free = 50).
 * - Nunca cachea resultados vacíos (movies: []).
 */

import {
  CINEMA_CONFIG,
  CINEMAS_LIST,
  CRON_WARMUP_CINEMAS,
  DEFAULT_FAVORITE_IDS,
  getPublicCinemasCatalog
} from "./cinemas.js";
import { MAX_SUBREQUESTS_PER_CRON, planCronWave } from "./cronPlan.js";
import { getTodayKey } from "./dateUtils.js";
import { fetchPublicineShowtimes } from "./providers/publicine.js";
import { fetchCineramaShowtimes } from "./providers/cinerama.js";
import { fetchSerpApiShowtimes } from "./providers/serpapi.js";
import { buildCorsHeaders, isAuthorizedAdminRefresh, isOriginAllowed } from "./security.js";
import { getMovieTrailer, getNowPlayingMovies, searchTmdbMovie } from "./tmdb.js";

const WORKER_VERSION = "5.2-spain";
const SHOWTIMES_TTL_SECONDS = 43200; // 12h
const MAX_SEARCH_QUERY_LEN = 120;

function jsonResponse(data, status, corsHeaders, cacheControl = "no-store") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Cache-Control": cacheControl
    }
  });
}

function scheduleKvPut(env, ctx, key, payload, ttlSeconds) {
  if (!env.CACHE) return Promise.resolve();
  const promise = env.CACHE.put(key, JSON.stringify(payload), { expirationTtl: ttlSeconds });
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(promise);
    return Promise.resolve();
  }
  return promise;
}

async function resolveCinemaShowtimes({
  cinemaId,
  cinema,
  targetDate,
  todayIso,
  env,
  ctx,
  forceRefresh = false,
  allowSerpFallback = true
}) {
  const kvKey = "showtimes:v4:" + targetDate + ":" + cinemaId;

  if (!forceRefresh && env.CACHE) {
    const cached = await env.CACHE.get(kvKey, "json");
    if (cached && Array.isArray(cached.movies) && cached.movies.length > 0) {
      return { ...cached, source: "kv", subrequestsUsed: 0 };
    }
  }

  let movies = [];
  let provider = "";
  let availableDays = [];
  let subrequestsUsed = 0;
  const attempts = [];

  // 1. Proveedor principal: Publicine.net (1 sola petición extrae los 7 días de la semana)
  const pubRes = await fetchPublicineShowtimes(cinema, targetDate, todayIso);
  subrequestsUsed += pubRes.subrequests || 0;
  availableDays = pubRes.availableDays;
  attempts.push(...pubRes.attempts);

  // Cachear en KV todos los días con sesiones descubiertos en esta única petición (nunca vacíos)
  if (env.CACHE && pubRes.byDate) {
    const dayKeys = Object.keys(pubRes.byDate);
    for (const dayIso of dayKeys) {
      const dayMovies = pubRes.byDate[dayIso];
      if (!Array.isArray(dayMovies) || dayMovies.length === 0) continue;
      const dayPayload = {
        cinemaId,
        date: dayIso,
        movies: dayMovies,
        availableDays,
        provider: "publicine",
        diagnostic: null
      };
      await scheduleKvPut(env, ctx, "showtimes:v4:" + dayIso + ":" + cinemaId, dayPayload, SHOWTIMES_TTL_SECONDS);
    }
  }

  if (pubRes.movies.length > 0) {
    movies = pubRes.movies;
    provider = "publicine";
  }

  // 2. Respaldo directo: Cinerama.es
  if (movies.length === 0 && cinema.cineramaUrl) {
    subrequestsUsed += 1;
    const cinRes = await fetchCineramaShowtimes(cinema, targetDate, todayIso);
    attempts.push(...cinRes.attempts);
    if (cinRes.movies.length > 0) {
      movies = cinRes.movies;
      provider = "cinerama";
    }
  }

  // 3. Último respaldo: SerpApi (deshabilitado en Cron para respetar cuota y límite de subpeticiones)
  if (movies.length === 0 && allowSerpFallback && env.SERPAPI_KEY) {
    subrequestsUsed += Array.isArray(cinema.queries) ? cinema.queries.length : 1;
    const serpRes = await fetchSerpApiShowtimes(cinema, targetDate, todayIso, env.SERPAPI_KEY);
    attempts.push(...serpRes.attempts);
    if (serpRes.movies.length > 0) {
      movies = serpRes.movies;
      provider = "serpapi";
    }
  }

  const diagnostic = movies.length === 0 ? { workerVersion: WORKER_VERSION, targetDate, attempts } : null;
  const payload = { cinemaId, date: targetDate, movies, availableDays, provider, diagnostic };

  // Regla crítica: nunca cachear resultados vacíos
  if (env.CACHE && movies.length > 0 && provider !== "publicine") {
    await scheduleKvPut(env, ctx, kvKey, payload, SHOWTIMES_TTL_SECONDS);
  }

  return { ...payload, source: provider || "live", subrequestsUsed };
}

async function runWarmupJob(controller, env, ctx, now = new Date()) {
  const startedAt = Date.now();
  const todayIso = getTodayKey(now);
  const cronExpr = (controller && controller.cron) || "";
  const plan = planCronWave({ cron: cronExpr, now, cinemas: CRON_WARMUP_CINEMAS });

  if (!plan.shouldRun) {
    console.log(JSON.stringify({
      event: "cron_skipped_dst_window",
      todayIso,
      madridHour: plan.hour,
      madridMinute: plan.minute,
      cron: cronExpr
    }));
    return;
  }

  let subrequestsUsed = 0;
  const stats = {
    event: "cron_warmup_complete",
    todayIso,
    madridHour: plan.hour,
    wave: plan.wave,
    moviesWarmed: false,
    cinemasAttempted: 0,
    cinemasOk: 0,
    cinemasEmpty: 0,
    cinemasError: 0,
    budgetStopped: false
  };

  if (plan.warmMovies && env.TMDB_TOKEN && subrequestsUsed + 3 <= MAX_SUBREQUESTS_PER_CRON) {
    try {
      subrequestsUsed += 3;
      const m = await getNowPlayingMovies({ env, ctx, todayIso, forceRefresh: true });
      stats.moviesWarmed = Array.isArray(m.movies) && m.movies.length > 0;
    } catch (err) {
      console.error(JSON.stringify({
        event: "cron_movies_error",
        error: err instanceof Error ? err.message : String(err)
      }));
    }
  }

  // Lotes controlados de 3 salas respetando el tope estricto de 40 subpeticiones por ejecución
  const BATCH_SIZE = 3;
  for (let i = 0; i < plan.cinemas.length; i += BATCH_SIZE) {
    const batch = plan.cinemas.slice(i, i + BATCH_SIZE);
    const neededWorstCase = batch.reduce((acc, c) => acc + 1 + (c.cineramaUrl ? 1 : 0), 0);
    if (subrequestsUsed + neededWorstCase > MAX_SUBREQUESTS_PER_CRON) {
      stats.budgetStopped = true;
      break;
    }

    await Promise.all(
      batch.map(async (cinema) => {
        stats.cinemasAttempted += 1;
        try {
          const res = await resolveCinemaShowtimes({
            cinemaId: cinema.id,
            cinema,
            targetDate: todayIso,
            todayIso,
            env,
            ctx,
            forceRefresh: true,
            allowSerpFallback: false
          });
          subrequestsUsed += res.subrequestsUsed || 1;
          if (res.movies && res.movies.length > 0) stats.cinemasOk += 1;
          else stats.cinemasEmpty += 1;
        } catch (err) {
          subrequestsUsed += 1;
          stats.cinemasError += 1;
          console.error(JSON.stringify({
            event: "cron_cinema_error",
            cinemaId: cinema.id,
            targetDate: todayIso,
            error: err instanceof Error ? err.message : String(err)
          }));
        }
      })
    );
  }

  stats.subrequestsUsed = subrequestsUsed;
  stats.durationMs = Date.now() - startedAt;
  console.log(JSON.stringify(stats));
}

export default {
  async fetch(request, env, ctx) {
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      if (!isOriginAllowed(request, env)) {
        return new Response(null, { status: 403, headers: { Vary: "Origin" } });
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return jsonResponse({ error: "Método no permitido" }, 405, corsHeaders);
    }

    if (!isOriginAllowed(request, env)) {
      return jsonResponse({ error: "Origen no permitido" }, 403, corsHeaders);
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const requestedRefresh = url.searchParams.get("refresh") === "1";
    const todayIso = getTodayKey();

    let forceRefresh = false;
    if (requestedRefresh) {
      const authorized = await isAuthorizedAdminRefresh(request, env);
      if (!authorized) {
        console.log(JSON.stringify({
          event: "unauthorized_refresh_blocked",
          path
        }));
        return jsonResponse({ error: "No autorizado para forzar refresco" }, 403, corsHeaders);
      }
      forceRefresh = true;
    }

    try {
      if (path === "/api/health") {
        return jsonResponse({
          ok: true,
          workerVersion: WORKER_VERSION,
          supportsDates: true,
          hasTmdb: Boolean(env.TMDB_TOKEN),
          hasSerp: Boolean(env.SERPAPI_KEY),
          hasKv: Boolean(env.CACHE),
          hasSearch: Boolean(env.TMDB_TOKEN),
          cinemaCount: CINEMAS_LIST.length,
          date: todayIso
        }, 200, corsHeaders);
      }

      if (path === "/api/cinemas") {
        return jsonResponse(
          {
            cinemas: getPublicCinemasCatalog(),
            defaults: DEFAULT_FAVORITE_IDS
          },
          200,
          corsHeaders,
          "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
        );
      }

      if (path === "/api/movies") {
        if (!env.TMDB_TOKEN) {
          return jsonResponse({ error: "Falta configurar TMDB_TOKEN" }, 500, corsHeaders);
        }
        const payload = await getNowPlayingMovies({ env, ctx, todayIso, forceRefresh });
        const cacheHdr = !forceRefresh && payload.movies && payload.movies.length > 0
          ? "public, max-age=180, s-maxage=1800, stale-while-revalidate=3600"
          : "no-store";
        return jsonResponse(payload, 200, corsHeaders, cacheHdr);
      }

      if (path === "/api/search") {
        const q = (url.searchParams.get("q") || "").trim().slice(0, MAX_SEARCH_QUERY_LEN);
        if (!q || !env.TMDB_TOKEN) {
          return jsonResponse({ movie: null }, 200, corsHeaders);
        }
        const payload = await searchTmdbMovie({ query: q, env, ctx, forceRefresh });
        const cacheHdr = !forceRefresh && payload.movie
          ? "public, max-age=3600, s-maxage=86400"
          : "no-store";
        return jsonResponse(payload, 200, corsHeaders, cacheHdr);
      }

      if (path === "/api/trailer") {
        const id = (url.searchParams.get("id") || "").trim();
        if (!id || !/^\d+$/.test(id) || !env.TMDB_TOKEN) {
          return jsonResponse({ error: "Falta id válido o TMDB_TOKEN" }, 400, corsHeaders);
        }
        const payload = await getMovieTrailer({ tmdbId: id, env, ctx, forceRefresh });
        const cacheHdr = !forceRefresh && payload.key
          ? "public, max-age=3600, s-maxage=86400"
          : "no-store";
        return jsonResponse(payload, 200, corsHeaders, cacheHdr);
      }

      if (path === "/api/showtimes") {
        const cinemaId = url.searchParams.get("cinema") || "";
        const cinema = CINEMA_CONFIG[cinemaId];
        if (!cinema) {
          return jsonResponse({ error: "Cine no válido" }, 400, corsHeaders);
        }

        const rawDate = (url.searchParams.get("date") || "").trim();
        const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayIso;
        const { subrequestsUsed: _ignored, ...payload } = await resolveCinemaShowtimes({
          cinemaId,
          cinema,
          targetDate,
          todayIso,
          env,
          ctx,
          forceRefresh
        });
        const cacheHdr = !forceRefresh && payload.movies && payload.movies.length > 0
          ? "public, max-age=180, s-maxage=1200, stale-while-revalidate=3600"
          : "no-store";
        return jsonResponse(payload, 200, corsHeaders, cacheHdr);
      }

      return jsonResponse({ error: "Ruta no encontrada" }, 404, corsHeaders);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error interno";
      console.error(JSON.stringify({
        event: "unhandled_request_error",
        path,
        error: message
      }));
      return jsonResponse({ error: "Error interno del servidor" }, 500, corsHeaders);
    }
  },

  async scheduled(controller, env, ctx) {
    const scheduledDate = controller && controller.scheduledTime
      ? new Date(controller.scheduledTime)
      : new Date();
    ctx.waitUntil(runWarmupJob(controller, env, ctx, scheduledDate));
  }
};
