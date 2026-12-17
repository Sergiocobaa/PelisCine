# Cartelera Express · Documento de Contexto y Especificación Técnica (Antigravity)

> **Propósito de este archivo:** Servir como fuente única de verdad para continuar el desarrollo en **Antigravity** sin perder historial, decisiones de diseño, soluciones a bugs críticos ni la hoja de ruta para convertir el prototipo personal en una web pública.

---

## 1. Resumen del proyecto y visión

**Cartelera Express** (`Cartelera.`) nació como una Web App personal (PC y móvil) para resolver un problema concreto en España: consultar en menos de 10 segundos qué películas valen la pena hoy y durante la semana en tus cines habituales, comparar horarios (`Digital`, `VOSE`, `ATMOS`, `IMAX`, `ICE`, `Català`) y ver tráileres sin anuncios, pop-ups ni webs lentas.

* **Estado actual:** Refactorizado en repositorio limpio (`apps/web` para Cloudflare Pages + `apps/worker` para Cloudflare Workers con Cron Triggers y KV).
* **Fase actual:** **Fase 1 (Beta pública en Barcelona y provincia)** sin cuentas de usuario, con 24 cines seleccionables y preparada para escalar a toda España en Fase 2.

---

## 2. Arquitectura y despliegue

### Frontend (`apps/web` · Cloudflare Pages)

* HTML/CSS/JS vanilla con ES Modules nativos, sin frameworks ni dependencias de build pesadas.
* **PWA real:** `manifest.json` estático, iconos PNG reales en `/icons/` (`180x180`, `192x192`, `512x512`) + `favicon.svg` editorial (`C.`), Service Worker (`sw.js`) con estrategia *stale-while-revalidate* y pantalla offline (`offline.html`), soporte `safe-area-inset-top/bottom` y `100dvh`, y metadatos OpenGraph / Twitter Cards.
* **Caché local en navegador (`localStorage` con respaldo en memoria):**
  * Estrenos TMDB del día: `ce_movies_YYYY-MM-DD`
  * Horarios por cine y fecha: `ce_showtimes_YYYY-MM-DD_<cinemaId>`
  * Búsquedas de carteles/metadatos TMDB (TTL 7 días): `ce_lookup_v3_<canonicalKey>`
  * Preferencias locales sin cuentas: `ce_favorite_cinemas_v1`, `ce_hide_past_showtimes`

### Backend (`apps/worker` · Cloudflare Workers `v5.0-public`)

* **Zona horaria:** `Europe/Madrid` (usando `Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" })`).
* **Variables secretas (`wrangler secret put` / `.dev.vars`, nunca en Git):**
  * `TMDB_TOKEN`: Read Access Token v4 (o API Key v3) de TMDB.
  * `SERPAPI_KEY`: API Key de SerpApi (opcional, último respaldo).
  * `ADMIN_REFRESH_TOKEN`: Secreto para autorizar refresco manual (`X-Admin-Token` / `Authorization: Bearer ...`).
* **Binding KV:** `CACHE` (TTL 12h para cartelera/horarios, 7 días para `/api/search` y `/api/trailer`).
* **Cron Triggers:** Programados en `wrangler.jsonc` para precalentar caché automáticamente a las **07:00 y 13:00 hora España (`Europe/Madrid`)** gestionando cambio horario CET/CEST.
* **Observabilidad:** Logs estructurados JSON y trazas habilitadas en `wrangler.jsonc`.
* **Nota de seguridad:** Rotar las claves de TMDB y SerpApi usadas en pruebas anteriores antes de pasar a producción.

### Endpoints del Worker

| Endpoint | Parámetros | Comportamiento |
| :--- | :--- | :--- |
| `GET /api/health` | — | Devuelve `ok`, `workerVersion`, `supportsDates`, `hasTmdb`, `hasSerp`, `hasKv`, `hasSearch`, `cinemaCount`, `date`. |
| `GET /api/cinemas` | — | Devuelve el catálogo público de cines disponibles en Barcelona y provincia. |
| `GET /api/movies` | `refresh=1` (solo con `X-Admin-Token`) | Consulta géneros (`es-ES`) + `now_playing` (`region=ES`, páginas 1 y 2) en TMDB. Caché KV 12h. |
| `GET /api/search` | `q=<titulo>` | Busca en TMDB `/search/movie` con separación estricta de secuelas/reestrenos y respaldo para títulos traducidos. Caché KV 7 días. |
| `GET /api/trailer` | `id=<tmdbId>` | Obtiene vídeos de TMDB (`es-ES`, respaldo `en-US`) y devuelve el mejor tráiler oficial de YouTube (`{ key, name }`). Caché KV 7 días. |
| `GET /api/showtimes` | `cinema=<id>`, `date=YYYY-MM-DD` | Devuelve horarios del día solicitado (`{ cinemaId, date, movies, availableDays, provider, diagnostic, source }`). Caché KV 12h. Nunca cachea `movies: []`. |

---

## 3. Sistema de diseño e identidad visual (NO romper)

Guía editorial cinematográfica minimalista inspirada en **MUBI, Apple TV+ y Letterboxd**.

### Tipografía (Google Fonts)

* **Display / Títulos / Ficha:** `'Newsreader', Georgia, serif` (en la cabecera `Cartelera.` el punto va en cursiva ámbar).
* **Interfaz y lectura:** `'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif`.
* **Datos tabulares (fechas, notas, horas, formatos, contadores):** `'IBM Plex Mono', monospace` siempre con `font-variant-numeric: tabular-nums`.

### Paleta de colores (CSS Custom Properties)

* `--bg-canvas`: `#0a0a0b` (carbón mate)
* `--bg-surface`: `#121214` / `--bg-surface-hover`: `#17171a` / `--bg-elevated`: `#19191d`
* `--border-hairline`: `#232327` / `--border-subtle`: `rgba(242, 239, 233, 0.16)`
* `--text-primary`: `#f2efe9` (blanco roto) / `--text-secondary`: `#9a968e` / `--text-muted`: `#68655f`
* `--accent`: `#d9a14a` (ámbar cinematográfico) / `--accent-soft`: `rgba(217, 161, 74, 0.14)`
* Estados: `--status-ok: #4ade80`, `--status-warn: #d9a14a`, `--status-err: #f87171`

---

## 4. Lógica de negocio crítica (NO romper)

1. **Catálogo unificado con «En mis cines» como vista por defecto.**
2. **Separación estricta de secuelas y reestrenos (`titleMatch.js`):**
   * *Dune (2021)* vs *Dune: Parte Dos (2024)* vs *Dune: Parte Tres (2026)* vs *Dune (1984)*.
   * Limpieza de prefijos (`Reestreno:`, `Preestreno:`, `Ciclo:`) y formatos (`(VOSE)`, `(CAT)`, `(3D)`, `(ATMOS)`, `(IMAX)`, `(ICE)`).
   * Prohibido emparejar si difiere `effInst` o `otherNums`, y prohibido `.includes()` parcial en títulos de 1 sola palabra.
3. **Soporte de títulos traducidos o con paréntesis (`The holiday (vacaciones)`).**
4. **Selector sincronizado de 7 días** compartido entre `En mis cines` y `Mis cines`.
5. **No cachear resultados vacíos** ni en Cloudflare KV ni en `localStorage`.

---

## 5. Reglas de trabajo

1. **Idioma:** Toda la interfaz y mensajes en **español** (respetando etiquetas como `Català` o `VOSE`).
2. **Preservar la identidad visual:** Sin gradientes llamativos, sombras pesadas ni tarjetas sobrecargadas.
3. **Proteger `titleMatch.js` con tests unitarios** (`npm test`).
4. **Cero secretos en el código:** Usar `wrangler secret put` y `.dev.vars`.
5. **Atribución obligatoria de TMDB** en el pie de página.
