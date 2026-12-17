import {
  DEFAULT_FAVORITE_IDS,
  FAVORITE_CINEMAS_KEY,
  HIDE_PAST_KEY,
  LOOKUP_PREFIX,
  LOOKUP_TTL_MS,
  MAX_FAVORITE_CINEMAS
} from "./config.js";

const memoryStore = {};

export function safeGet(key) {
  try {
    const v = window.localStorage.getItem(key);
    return v !== null ? v : (key in memoryStore ? memoryStore[key] : null);
  } catch {
    return key in memoryStore ? memoryStore[key] : null;
  }
}

export function safeSet(key, val) {
  memoryStore[key] = String(val);
  try {
    window.localStorage.setItem(key, String(val));
  } catch {
    // Respaldo en memoria activo
  }
}

export function safeRemove(key) {
  delete memoryStore[key];
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignorar en entornos restringidos
  }
}

export function hasSavedFavoriteCinemas() {
  const raw = safeGet(FAVORITE_CINEMAS_KEY);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

export function loadFavoriteCinemaIds(catalog) {
  const validIds = new Set(catalog.map((c) => c.id));
  const raw = safeGet(FAVORITE_CINEMAS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter((id) => validIds.has(id)).slice(0, MAX_FAVORITE_CINEMAS);
        if (cleaned.length > 0) return cleaned;
      }
    } catch {
      // Continuar con valores por defecto
    }
  }
  return DEFAULT_FAVORITE_IDS.filter((id) => validIds.has(id));
}

export function saveFavoriteCinemaIds(ids) {
  safeSet(FAVORITE_CINEMAS_KEY, JSON.stringify(ids.slice(0, MAX_FAVORITE_CINEMAS)));
}

export function loadHidePastPreference() {
  return safeGet(HIDE_PAST_KEY) === "true";
}

export function saveHidePastPreference(val) {
  safeSet(HIDE_PAST_KEY, String(Boolean(val)));
}

export function hydrateLookupsFromStorage() {
  const cache = {};
  try {
    const now = Date.now();
    const staleKeys = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (k.startsWith("ce_lookup_") && !k.startsWith(LOOKUP_PREFIX)) {
        staleKeys.push(k);
        continue;
      }
      if (!k.startsWith(LOOKUP_PREFIX)) continue;
      const canonKey = k.slice(LOOKUP_PREFIX.length);
      const parsed = JSON.parse(window.localStorage.getItem(k) || "null");
      if (parsed && parsed.ts && (now - parsed.ts) < LOOKUP_TTL_MS && parsed.movie) {
        cache[canonKey] = parsed.movie;
      }
    }
    staleKeys.forEach((k) => safeRemove(k));
  } catch {
    // Ignorar si localStorage no es enumerable
  }
  return cache;
}

export function clearAppCaches(upcomingDays, cinemas) {
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (k.startsWith("ce_movies_") || k.startsWith("ce_showtimes_") || k.startsWith("ce_lookup_")) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => safeRemove(k));
  } catch {
    upcomingDays.forEach((day) => {
      cinemas.forEach((c) => safeRemove(`ce_showtimes_${day.iso}_${c.id}`));
    });
  }
}
