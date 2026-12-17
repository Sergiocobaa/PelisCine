/**
 * Utilidades de fecha y hora en zona horaria Europe/Madrid.
 */

export function getTodayKey(now = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function getMadridTimeParts(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? now.getUTCHours());
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? now.getUTCMinutes());
    return {
      hour: Number.isFinite(hour) ? hour : now.getUTCHours(),
      minute: Number.isFinite(minute) ? minute : now.getUTCMinutes()
    };
  } catch {
    return { hour: now.getUTCHours(), minute: now.getUTCMinutes() };
  }
}

export function getMadridHour(now = new Date()) {
  return getMadridTimeParts(now).hour;
}

export function addDaysIso(iso, offset) {
  const parts = iso.split("-").map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + offset));
  return d.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso, toIso) {
  const a = fromIso.split("-").map(Number);
  const b = toIso.split("-").map(Number);
  const t1 = Date.UTC(a[0], a[1] - 1, a[2]);
  const t2 = Date.UTC(b[0], b[1] - 1, b[2]);
  return Math.round((t2 - t1) / 86400000);
}
