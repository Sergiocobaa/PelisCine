import { cleanTitleForSearch } from "./titleMatch.js";

export function getYoutubeSearchUrl(title, year) {
  const q = `${cleanTitleForSearch(title)} ${year || ""} trailer oficial español`.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

export function getGoogleShowtimesUrl(query) {
  return `https://www.google.es/search?q=${encodeURIComponent(query)}`;
}

export function getLetterboxdUrl(title, originalTitle, year) {
  const q = `${cleanTitleForSearch(originalTitle || title)} ${year || ""}`.trim();
  return `https://letterboxd.com/search/${encodeURIComponent(q)}/`;
}

export function getFilmAffinityUrl(title, year) {
  const q = `${cleanTitleForSearch(title)} ${year || ""}`.trim();
  return `https://www.filmaffinity.com/es/search.php?stext=${encodeURIComponent(q)}`;
}

/**
 * Construye un mensaje claro y listo para enviar por WhatsApp con el plan de cine.
 * Si se pasa `singleSession = { cinemaName, format, time }`, comparte ese pase concreto;
 * si no, resume los horarios disponibles de la película en los cines seleccionados.
 */
export function buildWhatsAppPlanText({ title, dayPhrase, sessionsSummary = [], singleSession = null, pageUrl = "" }) {
  const lines = [];
  if (singleSession) {
    lines.push(`🎬 Plan de cine ${dayPhrase || "hoy"}:`);
    lines.push(`*${title}*`);
    const fmtPart = singleSession.format && singleSession.format !== "Digital"
      ? ` (${singleSession.format})`
      : "";
    lines.push(`📍 ${singleSession.cinemaName} · ${singleSession.time}${fmtPart}`);
  } else {
    lines.push(`🎬 ¿Vamos al cine ${dayPhrase || "hoy"}?`);
    lines.push(`*${title}*`);
    if (sessionsSummary.length > 0) {
      sessionsSummary.slice(0, 4).forEach((entry) => {
        const parts = entry.showings.map((sh) => {
          const fmt = sh.format && sh.format !== "Digital" ? `${sh.format}: ` : "";
          return `${fmt}${sh.times.join(", ")}`;
        });
        lines.push(`📍 ${entry.cinemaName} — ${parts.join(" | ")}`);
      });
    }
  }

  if (pageUrl) {
    lines.push("");
    lines.push(`Visto en Cartelera.: ${pageUrl}`);
  }
  return lines.join("\n");
}

export function getWhatsAppShareUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function sharePlanViaWhatsApp(params, onFeedback) {
  const text = buildWhatsAppPlanText(params);
  const waUrl = getWhatsAppShareUrl(text);
  const win = window.open(waUrl, "_blank", "noopener,noreferrer");
  if (!win && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(text).then(() => {
      if (onFeedback) onFeedback("Plan copiado al portapapeles para WhatsApp");
    }).catch(() => {});
  } else if (onFeedback) {
    onFeedback("Abriendo WhatsApp con el plan...");
  }
}
