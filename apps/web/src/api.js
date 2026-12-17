import { getApiBaseUrl } from "./config.js";

export async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 18000) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, { ...options, signal: controller ? controller.signal : undefined });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const msg = data && data.error ? data.error : `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function fetchHealth() {
  return fetchJsonWithTimeout(`${getApiBaseUrl()}/api/health`, {}, 8000);
}

export function fetchCinemasCatalog() {
  return fetchJsonWithTimeout(`${getApiBaseUrl()}/api/cinemas`, {}, 8000);
}

export function fetchMovies() {
  return fetchJsonWithTimeout(`${getApiBaseUrl()}/api/movies`, {}, 15000);
}

export function fetchCinemaShowtimes(cinemaId, dateIso) {
  const base = getApiBaseUrl();
  const qs = `cinema=${encodeURIComponent(cinemaId)}&date=${encodeURIComponent(dateIso)}`;
  return fetchJsonWithTimeout(`${base}/api/showtimes?${qs}`, {}, 25000);
}

export function searchMovieMetadata(query) {
  const base = getApiBaseUrl();
  return fetchJsonWithTimeout(`${base}/api/search?q=${encodeURIComponent(query)}`, {}, 10000);
}

export function fetchTrailerKey(tmdbId) {
  const base = getApiBaseUrl();
  return fetchJsonWithTimeout(`${base}/api/trailer?id=${encodeURIComponent(tmdbId)}`, {}, 10000);
}
