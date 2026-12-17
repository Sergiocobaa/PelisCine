import { CRON_WARMUP_CINEMAS } from "./cinemas.js";
import { getMadridTimeParts } from "./dateUtils.js";

export const MAX_SUBREQUESTS_PER_CRON = 40; // Margen seguro bajo el límite de 50 de Cloudflare Free

/**
 * Calcula qué tanda del Cron corresponde ejecutar para no superar nunca MAX_SUBREQUESTS_PER_CRON (40).
 * Con el catálogo nacional (~284 salas), el Cron precalienta las 24 salas flagship en 2 tandas de 12;
 * el resto del país se cachea bajo demanda los 7 días de golpe en KV (12h).
 * - Tanda 1 (minuto :00): TMDB (3 fetch) + primera mitad de salas flagship (12 fetch -> total ~15).
 * - Tanda 2 (minuto :05): segunda mitad de salas flagship (12 fetch -> total ~12).
 */
export function planCronWave({ cron = "", now = new Date(), cinemas = CRON_WARMUP_CINEMAS } = {}) {
  const { hour, minute } = getMadridTimeParts(now);
  const isTargetHour = hour === 7 || hour === 13;
  const midpoint = Math.ceil(cinemas.length / 2);

  const isWave2 = cron.startsWith("5 ") || minute >= 5;
  const wave = isWave2 ? 2 : 1;
  const waveCinemas = isWave2 ? cinemas.slice(midpoint) : cinemas.slice(0, midpoint);
  const warmMovies = !isWave2;

  const worstCaseSubrequests =
    (warmMovies ? 3 : 0) +
    waveCinemas.reduce((acc, c) => acc + 1 + (c.cineramaUrl ? 1 : 0), 0);

  return {
    shouldRun: isTargetHour,
    hour,
    minute,
    wave,
    warmMovies,
    cinemas: waveCinemas,
    estimatedSubrequests: (warmMovies ? 3 : 0) + waveCinemas.length,
    worstCaseSubrequests
  };
}
