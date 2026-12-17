/**
 * Seguridad del Worker:
 * - CORS restringido por lista blanca (`env.ALLOWED_ORIGINS`), con soporte para previews de Pages
 *   si el patrón usa comodín de subdominio (p. ej. `https://*.cartelera-express.pages.dev`).
 * - Verificación de `ADMIN_REFRESH_TOKEN` en tiempo constante mediante Web Crypto SHA-256 + timingSafeEqual.
 */

function parseAllowedOrigins(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function originMatchesPattern(origin, pattern) {
  if (!origin || !pattern) return false;
  if (pattern === "*") return true;
  if (origin === pattern) return true;

  if (pattern.includes("*")) {
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, "[a-z0-9-]+");
    return new RegExp("^" + escaped + "$", "i").test(origin);
  }
  return false;
}

export function buildCorsHeaders(request, env) {
  const reqOrigin = (request.headers.get("Origin") || "").trim().replace(/\/+$/, "");
  const allowedList = parseAllowedOrigins(env && env.ALLOWED_ORIGINS);

  const headers = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Token, Authorization",
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin"
  };

  if (allowedList.length === 0) {
    // Fallback solo para entornos locales sin ALLOWED_ORIGINS configurado
    headers["Access-Control-Allow-Origin"] = reqOrigin || "*";
    return headers;
  }

  if (reqOrigin && allowedList.some((pattern) => originMatchesPattern(reqOrigin, pattern))) {
    headers["Access-Control-Allow-Origin"] = reqOrigin;
  } else if (!reqOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedList[0];
  }

  return headers;
}

export function isOriginAllowed(request, env) {
  const reqOrigin = (request.headers.get("Origin") || "").trim().replace(/\/+$/, "");
  if (!reqOrigin) return true; // Peticiones server-to-server / curl sin Origin
  const allowedList = parseAllowedOrigins(env && env.ALLOWED_ORIGINS);
  if (allowedList.length === 0) return true;
  return allowedList.some((pattern) => originMatchesPattern(reqOrigin, pattern));
}

export async function timingSafeTokenEqual(provided, expected) {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(String(provided))),
    crypto.subtle.digest("SHA-256", encoder.encode(String(expected)))
  ]);
  if (typeof crypto.subtle.timingSafeEqual === "function") {
    return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
  }
  const a = new Uint8Array(providedHash);
  const b = new Uint8Array(expectedHash);
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function isAuthorizedAdminRefresh(request, env) {
  const expected = env && env.ADMIN_REFRESH_TOKEN ? String(env.ADMIN_REFRESH_TOKEN).trim() : "";
  if (!expected) return false;

  const headerToken = (request.headers.get("X-Admin-Token") || "").trim();
  const authHeader = (request.headers.get("Authorization") || "").trim();
  const bearerToken = /^Bearer\s+(.+)$/i.test(authHeader) ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
  const provided = headerToken || bearerToken;

  if (!provided) return false;
  return timingSafeTokenEqual(provided, expected);
}
