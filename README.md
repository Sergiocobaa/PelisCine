# Cartelera Express (`Cartelera.`)

Guía editorial minimalista de cartelera y horarios de cine para **Barcelona y provincia** (Beta Fase 1). Sin cuentas, sin anuncios y optimizada para PC y móvil como PWA.

## Estructura del repositorio

```text
├── ANTIGRAVITY.md              # Documento de contexto, diseño y reglas críticas
├── package.json                # Scripts de tests, desarrollo y despliegue
├── apps/
│   ├── web/                    # Frontend estático (Cloudflare Pages + PWA real)
│   │   ├── index.html
│   │   ├── manifest.json
│   │   ├── sw.js
│   │   ├── offline.html
│   │   ├── icons/              # favicon.svg, icon-192.png, icon-512.png, apple-touch-icon.png, tmdb-logo.svg
│   │   ├── styles/main.css
│   │   └── src/                # ES Modules nativos (config, titleMatch, api, share, pwa, ui/*)
│   └── worker/                 # Backend API + Cron Triggers (Cloudflare Workers)
│       ├── wrangler.jsonc      # KV binding (CACHE), Cron 07:00/13:00 Madrid, observabilidad
│       ├── .dev.vars.example   # Plantilla de secretos locales
│       └── src/                # index.js, cinemas.js (27 salas), security.js, tmdb.js, titleMatch.js, providers/*
└── tests/                      # Tests unitarios nativos (node --test)
```

## Requisitos previos

- **Node.js 20+** (`npm install` para disponer de `wrangler` v4).
- Cuenta en **Cloudflare** (Workers + KV + Pages).

## Desarrollo local

1. Instala dependencias y crea tus secretos locales (nunca en Git):
   ```bash
   npm install
   cp apps/worker/.dev.vars.example apps/worker/.dev.vars
   # Edita apps/worker/.dev.vars con TMDB_TOKEN y ADMIN_REFRESH_TOKEN
   ```
2. Ejecuta los tests unitarios:
   ```bash
   npm test
   ```
3. Arranca Worker y Web en local:
   ```bash
   npm run dev:worker
   npm run dev:web
   ```

## Despliegue en Cloudflare (Producción)

1. Crea el namespace KV y pega su `id` en `apps/worker/wrangler.jsonc`:
   ```bash
   npx wrangler kv namespace create CACHE --config apps/worker/wrangler.jsonc
   ```
2. Ajusta `ALLOWED_ORIGINS` en `apps/worker/wrangler.jsonc` a tu dominio final (p. ej. `https://cartelera-express.pages.dev` o tu dominio propio).
3. Carga los secretos en Cloudflare (**rota cualquier clave usada en pruebas anteriores**):
   ```bash
   npx wrangler secret put TMDB_TOKEN --config apps/worker/wrangler.jsonc
   npx wrangler secret put ADMIN_REFRESH_TOKEN --config apps/worker/wrangler.jsonc
   # Opcional (solo último respaldo):
   npx wrangler secret put SERPAPI_KEY --config apps/worker/wrangler.jsonc
   ```
4. Despliega el Worker (incluye Cron Triggers automáticos a las 07:00 y 13:00 hora España):
   ```bash
   npm run deploy:worker
   ```
5. Despliega el frontend en Cloudflare Pages:
   ```bash
   npm run deploy:web
   ```

## Refresco manual protegido (solo administrador)

El parámetro `?refresh=1` está bloqueado para el tráfico público (`403`). Para forzar un refresco manual usa tu secreto:

```bash
curl -H "X-Admin-Token: TU_ADMIN_REFRESH_TOKEN" "https://pelis.sergiocobaa.workers.dev/api/movies?refresh=1"
```

## Atribución

Este producto utiliza la API de TMDB pero no está avalado ni certificado por TMDB.
