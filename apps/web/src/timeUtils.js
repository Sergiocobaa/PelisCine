/**
 * Utilidades de fecha, franja horaria (Tarde 16–19h, Noche 20h+), ocultación de pases pasados
 * y cálculo de distancia geográfica (Haversine) para "Cines cerca de mí".
 */

export function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getTodayISO(now = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(now);
  } catch {
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
}

export function isTodayISO(dateIso, now = new Date()) {
  return dateIso === getTodayISO(now);
}

export function getCurrentMadridMinutes(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return h * 60 + m;
  } catch {
    return now.getHours() * 60 + now.getMinutes();
  }
}

export function parseTimeToMinutes(hhmm) {
  const m = String(hhmm || "").trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  // Sesiones de madrugada (00:00 - 03:59) pertenecen al final de la jornada nocturna
  const effectiveHour = h < 4 ? h + 24 : h;
  return effectiveHour * 60 + min;
}

export function isPastShowtime(hhmm, dateIso, now = new Date()) {
  if (dateIso !== getTodayISO(now)) return false;
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return false;
  const nowMins = getCurrentMadridMinutes(now);
  return mins < nowMins;
}

export function matchesTimeSlot(hhmm, slot) {
  if (!slot || slot === "all") return true;
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return true;
  if (slot === "afternoon") {
    // Tarde: 16:00 a 19:59
    return mins >= 16 * 60 && mins < 20 * 60;
  }
  if (slot === "night") {
    // Noche: 20:00 en adelante (incluye sesiones de madrugada 00:xx)
    return mins >= 20 * 60;
  }
  return true;
}

export function filterTimesList(times, { timeSlot = "all", hidePast = false, dateIso = "", now = new Date() } = {}) {
  return (Array.isArray(times) ? times : []).filter((t) => {
    if (!matchesTimeSlot(t, timeSlot)) return false;
    if (hidePast && isPastShowtime(t, dateIso, now)) return false;
    return true;
  });
}

export function filterShowingsList(showings, opts = {}) {
  return (Array.isArray(showings) ? showings : [])
    .map((sh) => ({
      ...sh,
      times: filterTimesList(sh.times, opts)
    }))
    .filter((sh) => sh.times.length > 0);
}

export function isVoseFormat(formatText, rawTitle) {
  const txt = `${formatText || ""} ${rawTitle || ""}`;
  return /\b(vose|v\.o\.s\.e|vos|v\.o\.s|subtitulad|original\s+sub)\b/i.test(txt);
}

export function isSpecialFormat(formatText) {
  return /\b(imax|isense|atmos|dolby|4de|ice|screenx|3d|laser|láser|macro\s*xe|vip|junior)\b/i.test(formatText || "");
}

export function buildUpcomingDays(count = 7, now = new Date()) {
  const days = [];
  const todayIso = getTodayISO(now);
  const [y0, m0, d0] = todayIso.split("-").map(Number);

  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(y0, m0 - 1, d0 + i, 12, 0, 0));
    const iso = d.toISOString().slice(0, 10);

    let weekdayLabel = "";
    let shortMonth = "";
    try {
      weekdayLabel = new Intl.DateTimeFormat("es-ES", { weekday: "short", timeZone: "UTC" }).format(d).replace(/\./g, "");
      weekdayLabel = weekdayLabel.charAt(0).toUpperCase() + weekdayLabel.slice(1);
      shortMonth = new Intl.DateTimeFormat("es-ES", { month: "short", timeZone: "UTC" }).format(d).replace(/\./g, "");
    } catch {
      weekdayLabel = iso.slice(5);
    }

    const dayNum = d.getUTCDate();
    const label = i === 0 ? "Hoy" : (i === 1 ? "Mañana" : weekdayLabel);
    const numLabel = `${dayNum} ${shortMonth}`.trim();
    const phrase = i === 0 ? "hoy" : (i === 1 ? "mañana" : `el ${weekdayLabel.toLowerCase()} ${dayNum} ${shortMonth}`.trim());

    days.push({ iso, offset: i, label, numLabel, shortLabel: `${label} ${dayNum}`, phrase });
  }
  return days;
}

export function formatShortHeaderDate(now = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      weekday: "short",
      day: "numeric",
      month: "short"
    }).format(now);
    return fmt.replace(/\./g, "").toUpperCase();
  } catch {
    return getTodayISO(now);
  }
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
