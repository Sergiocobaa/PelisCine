import { diffDaysIso } from "../dateUtils.js";

export function normalizeSerpShowtimes(serpData, targetDateIso, todayIso) {
  const blocks = Array.isArray(serpData && serpData.showtimes)
    ? serpData.showtimes
    : (serpData && serpData.knowledge_graph && Array.isArray(serpData.knowledge_graph.showtimes)
        ? serpData.knowledge_graph.showtimes
        : []);
  if (!blocks.length) return [];

  const offset = diffDaysIso(todayIso, targetDateIso);
  const dayNum = String(Number(targetDateIso.slice(8, 10)));

  let chosen = blocks.find((b) => {
    const txt = ((b.day || "") + " " + (b.date || "")).toLowerCase();
    if (offset === 0 && /\b(?:hoy|today)\b/.test(txt)) return true;
    if (offset === 1 && /\b(?:ma[nñ]ana|tomorrow)\b/.test(txt)) return true;
    return new RegExp("(^|\\D)0?" + dayNum + "(\\D|$)").test(b.date || "");
  });
  if (!chosen && offset >= 0 && offset < blocks.length) chosen = blocks[offset];
  if (!chosen) return [];

  const result = [];
  const pushMovie = (title, showingArr) => {
    if (!title) return;
    const showings = (showingArr || [])
      .map((s) => ({
        format: s.type || "Digital",
        times: Array.isArray(s.time) ? s.time : (typeof s.time === "string" ? [s.time] : [])
      }))
      .filter((s) => s.times.length > 0);
    if (showings.length > 0) result.push({ title, showings });
  };

  if (Array.isArray(chosen.movies) && chosen.movies.length) {
    chosen.movies.forEach((m) => pushMovie(m.name || m.title, m.showing));
  }
  if (Array.isArray(chosen.theaters) && chosen.theaters.length) {
    chosen.theaters.forEach((t) => {
      if (Array.isArray(t.movies)) {
        t.movies.forEach((m) => pushMovie(m.name || m.title, m.showing));
      }
    });
  }
  return result;
}

export async function querySerpApi(query, location, apiKey) {
  const serpUrl = new URL("https://serpapi.com/search.json");
  serpUrl.searchParams.set("engine", "google");
  serpUrl.searchParams.set("google_domain", "google.es");
  serpUrl.searchParams.set("gl", "es");
  serpUrl.searchParams.set("hl", "es");
  serpUrl.searchParams.set("location", location);
  serpUrl.searchParams.set("q", query);
  serpUrl.searchParams.set("api_key", apiKey);
  const res = await fetch(serpUrl.toString());
  return res.json();
}

export async function fetchSerpApiShowtimes(cinema, targetDate, todayIso, apiKey) {
  const attempts = [];
  let movies = [];

  if (!apiKey || !Array.isArray(cinema.queries)) {
    return { movies, attempts };
  }

  for (const q of cinema.queries) {
    try {
      const serpData = await querySerpApi(q, cinema.location, apiKey);
      if (serpData && serpData.error) {
        attempts.push({ provider: "serpapi", q, error: serpData.error });
        break;
      }
      const parsed = normalizeSerpShowtimes(serpData, targetDate, todayIso);
      attempts.push({ provider: "serpapi", q, date: targetDate, count: parsed.length });
      if (parsed.length > 0) {
        movies = parsed;
        break;
      }
    } catch (err) {
      attempts.push({
        provider: "serpapi",
        q,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }

  return { movies, attempts };
}
