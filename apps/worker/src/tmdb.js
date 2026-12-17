import { cleanTitleForSearch, parseTitleSignature, pickBestTmdbMovie } from "./titleMatch.js";

const MOVIES_TTL_SECONDS = 43200; // 12h
const SEARCH_TTL_SECONDS = 604800; // 7 días
const TRAILER_TTL_SECONDS = 604800; // 7 días

export async function tmdbRequest(path, params, token) {
  const url = new URL("https://api.themoviedb.org/3" + path);
  Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
  const headers = { Accept: "application/json" };
  if (token.length > 40) {
    headers["Authorization"] = "Bearer " + token;
  } else {
    url.searchParams.set("api_key", token);
  }
  const res = await fetch(url.toString(), { headers });
  if (!res.ok) throw new Error("TMDB HTTP " + res.status);
  return res.json();
}

export async function getNowPlayingMovies({ env, ctx, todayIso, forceRefresh = false }) {
  const kvKey = "movies:" + todayIso;
  if (!forceRefresh && env.CACHE) {
    const cached = await env.CACHE.get(kvKey, "json");
    if (cached && Array.isArray(cached.movies) && cached.movies.length > 0) {
      return { ...cached, source: "kv" };
    }
  }

  const [genresRes, p1, p2] = await Promise.all([
    tmdbRequest("/genre/movie/list", { language: "es-ES" }, env.TMDB_TOKEN),
    tmdbRequest("/movie/now_playing", { language: "es-ES", region: "ES", page: "1" }, env.TMDB_TOKEN),
    tmdbRequest("/movie/now_playing", { language: "es-ES", region: "ES", page: "2" }, env.TMDB_TOKEN)
  ]);

  const genresMap = {};
  (genresRes.genres || []).forEach((g) => {
    genresMap[g.id] = g.name;
  });

  const seen = new Set();
  const movies = [];
  [...(p1.results || []), ...(p2.results || [])].forEach((m) => {
    if (m && m.id && !seen.has(m.id)) {
      seen.add(m.id);
      movies.push(m);
    }
  });

  const payload = { genresMap, movies };
  if (env.CACHE && movies.length > 0) {
    const putPromise = env.CACHE.put(kvKey, JSON.stringify(payload), { expirationTtl: MOVIES_TTL_SECONDS });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putPromise);
    else await putPromise;
  }

  return { ...payload, source: "live" };
}

export async function searchTmdbMovie({ query, env, ctx, forceRefresh = false }) {
  const q = String(query || "").trim();
  if (!q || !env.TMDB_TOKEN) return { movie: null };

  const sig = parseTitleSignature(q);
  const kvKey = "search:v3:" + (sig.base || q.toLowerCase()) + ":" + sig.effInst + ":" + (sig.year || "");
  if (!forceRefresh && env.CACHE) {
    const cached = await env.CACHE.get(kvKey, "json");
    if (cached && cached.movie) return cached;
  }

  const cleanQ = cleanTitleForSearch(q).replace(/\(\s*(?:19|20)\d{2}\s*\)/g, "").trim() || q;
  const data = await tmdbRequest("/search/movie", { language: "es-ES", query: cleanQ, include_adult: "false" }, env.TMDB_TOKEN);
  let candidates = Array.isArray(data.results) ? data.results : [];
  let movie = pickBestTmdbMovie(q, candidates, false);

  if (!movie) {
    const mainPart = cleanQ.replace(/\s*\([^()]+\)\s*$/, "").split(/\.\s+|:\s+/)[0].trim();
    if (mainPart && mainPart.length >= 4 && mainPart.toLowerCase() !== cleanQ.toLowerCase()) {
      const dataMain = await tmdbRequest("/search/movie", { language: "es-ES", query: mainPart, include_adult: "false" }, env.TMDB_TOKEN);
      candidates = candidates.concat(Array.isArray(dataMain.results) ? dataMain.results : []);
      movie = pickBestTmdbMovie(q, candidates, false);
    }
  }

  if (!movie && sig.base && sig.base !== cleanQ.toLowerCase()) {
    const dataBase = await tmdbRequest("/search/movie", { language: "es-ES", query: sig.base, include_adult: "false" }, env.TMDB_TOKEN);
    candidates = candidates.concat(Array.isArray(dataBase.results) ? dataBase.results : []);
    movie = pickBestTmdbMovie(q, candidates, false);
  }

  if (!movie && candidates.length) {
    movie = pickBestTmdbMovie(q, candidates, true);
  }

  const payload = { movie };
  if (env.CACHE && movie) {
    const putPromise = env.CACHE.put(kvKey, JSON.stringify(payload), { expirationTtl: SEARCH_TTL_SECONDS });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putPromise);
    else await putPromise;
  }

  return payload;
}

export async function getMovieTrailer({ tmdbId, env, ctx, forceRefresh = false }) {
  const id = String(tmdbId || "").trim();
  const kvKey = "trailer:v1:" + id;

  if (!forceRefresh && env.CACHE) {
    const cached = await env.CACHE.get(kvKey, "json");
    if (cached && cached.key) return cached;
  }

  let data = await tmdbRequest("/movie/" + encodeURIComponent(id) + "/videos", { language: "es-ES" }, env.TMDB_TOKEN);
  let videos = data.results || [];
  if (!videos.length) {
    data = await tmdbRequest("/movie/" + encodeURIComponent(id) + "/videos", { language: "en-US" }, env.TMDB_TOKEN);
    videos = data.results || [];
  }

  const yt = videos.filter((v) => v.site === "YouTube" && v.key);
  const best = yt.find((v) => v.type === "Trailer" && v.official) || yt.find((v) => v.type === "Trailer") || yt[0] || null;
  const payload = best ? { key: best.key, name: best.name } : { key: null };

  if (env.CACHE && payload.key) {
    const putPromise = env.CACHE.put(kvKey, JSON.stringify(payload), { expirationTtl: TRAILER_TTL_SECONDS });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putPromise);
    else await putPromise;
  }

  return payload;
}
