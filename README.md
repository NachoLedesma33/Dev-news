# Dev-News

Lector de noticias para desarrolladores: **Next.js 15** (App Router) + **Tailwind CSS v4**, instalable como PWA.

**Producción:** https://dev-news-taupe.vercel.app

## Fuentes

| Fuente | Contenido |
| --- | --- |
| Hacker News | Feeds `top`/`new`/`best`/`ask`/`show`/`jobs` (Firebase + búsqueda Algolia) |
| Lobsters | Últimas historias y discusión propia |
| DEV.to | Artículos con carátula, reacciones y cuerpo completo en el detalle |
| GitHub Releases | Releases estables de 9 repos (next.js, react, node, deno, bun, uv, ruff, rust, tailwindcss) |
| RSS blogs | 12 blogs (Rust, Vercel, Python, Cloudflare, OpenAI, GitHub Changelog, …) con imagen destacada |
| **All sources** | Timeline mixta de las 5 fuentes, ordenada por fecha (los scores nunca se mezclan) |

## Funcionalidades

**Lectura**

- Detalle interno por historia (`/item/<id>`) con cuerpo limpio, discusión en la app (HN/Lobsters/DEV.to), historias relacionadas y navegación anterior/siguiente con `←`/`→`.
- Búsqueda server-side, filtro por fecha (`all`, `24h`, `7d`, `30d`) en las 5 fuentes, paginación con scroll infinito (página de 30).
- Preferencias de lectura persistidas: tamaño de texto (`+`/`−`) y serif en detalle y comentarios.
- Compartir con Web Share API en móvil y portapapeles en escritorio; comentarios colapsables por hilo.

**Organización (todo local, sin cuenta)**

- Guardadas (bookmarks) con snapshots completos: ordenar, buscar, exportar/importar JSON y limpiar en dos pasos.
- **Tags** por historia guardada (máx. 5), con filtro por tag en la vista de guardadas.
- Otras dos colecciones: leídas (con filtro “unread only” y “estantería” *Continue reading*) y ocultas (con su propia vista para restaurar). Marcador **New** para lo publicado desde tu última visita y filtro “New only”.

**Navegación por teclado**

- `j`/`k` o `↑`/`↓` mueven el foco entre historias; `Enter` abre, `o` abre original, `b` guarda, `r` marca leída, `h` oculta, `y` copia el enlace, `u` alterna unread-only, `s` alterna guardadas, `/` busca, `?` muestra la ayuda completa.
- Paleta de comandos con `⌘K` / `Ctrl+K` (fuentes, feeds, fechas, tags, acciones).

**PWA**

- Manifest (`src/app/manifest.ts`) con íconos 192/512/maskable y apple-touch-icon; instalable en escritorio y móvil.
- Service worker (`public/sw.js`, solo en producción): navegaciones network-first con fallback cacheado y página offline (`public/offline.html`); assets estáticos cache-first. `/api/news` es siempre network-only para no mostrar datos viejos.

## Parámetros de URL

Todos los filtros viven en la URL (compartibles y con botón atrás):

| Param | Valores | Efecto |
| --- | --- | --- |
| `source` | `hn` (default), `lobsters`, `devto`, `github`, `rss`, `all` | Fuente activa |
| `feed` | `top`, `new`, `best`, `ask`, `show`, `jobs` | Feed HN |
| `q` | texto | Búsqueda |
| `since` | `all`, `24h`, `7d`, `30d` | Ventana de publicación |
| `bookmarks=1` | — | Vista de guardadas |
| `bsort` | `saved`, `newest`, `oldest`, `title`, `discussed` | Orden de guardadas |
| `tag` | texto | Filtrar guardadas por tag |
| `unread=1` | — | Solo no leídas |
| `new=1` | — | Solo publicadas desde tu última visita |
| `hidden=1` | — | Solo historias ocultas |

## Desarrollo local

```bash
pnpm install
pnpm run dev        # http://localhost:3000 — no necesita backend Python
```

En local responde la ruta Next (`src/app/api/news/route.ts`); si las APIs externas fallan, HN sin filtro cae a datos mock de ejemplo con aviso ámbar.

**Variable opcional:** `GITHUB_TOKEN` (server-side, nunca llega al cliente) sube el límite de la API de GitHub de 60 a 5000 req/h por IP. En producción se configura como variable de entorno en Vercel (Production) y requiere redeploy; nunca la pegues en el repo ni en un chat.

## Arquitectura

Hay **dos implementaciones de la misma API con paridad obligada** (cualquier cambio en una va en la otra):

- **Local:** ruta Next.js en `src/app/api/news/route.ts` (TypeScript).
- **Producción (Vercel):** `vercel.json` reescribe `/api/*` a la función Python `api/index.py` (FastAPI, `api/hn_app/`).

IDs namespaced por fuente: `hn:<n>`, `lobsters:<id>`, `devto:<id>`, `github:<repo>@<tag>`, `rss:<host>:<hash>`. Caché server-side: 120s general, 30 min para GitHub/RSS.

El estado del usuario es 100% client-only en `localStorage`: bookmarks (`devnews-bookmarks-v2`), leídas y continue-reading (`devnews-read-v1`, `devnews-read-items-v1`), ocultas (`devnews-hidden-v1`), última visita (`devnews-last-visit-v1`) y preferencias de lectura (`devnews-reader-prefs-v1`), con sync entre tabs vía evento `storage`.

## Comandos

| Comando | Acción |
| --- | --- |
| `pnpm run dev` | Servidor de desarrollo |
| `pnpm run build` | Build de producción (incluye tipos y lint) |
| `pnpm run lint` | ESLint |
| `pnpm run start` | Servidor de producción local |
| `python -m py_compile api/hn_app/services/hn_service.py api/hn_app/routers/news.py api/hn_app/schemas/news.py` | Chequeo de sintaxis Python |

## Despliegue

Vercel está conectado al repo: cada push a `main` despliega automáticamente en https://dev-news-taupe.vercel.app. La función Python corre con `maxDuration: 10s` (plan Hobby); el detalle de historias pesadas puede tardar unos segundos en frío.

## Estructura

```
src/
├── app/
│   ├── page.tsx              # Home: filtros, listas, teclado, paleta, shelf
│   ├── item/[uid]/page.tsx   # Detalle: cuerpo, comentarios, tags, prev/next
│   ├── api/news/route.ts     # API local (paridad con Python)
│   ├── manifest.ts           # Manifest PWA
│   └── layout.tsx            # Metadatos + registro del SW
├── components/               # news-card, navbar, paleta, diálogo de atajos, footer, pwa-register
├── hooks/                    # use-news, use-bookmarks, use-read-items, use-hidden-items
├── lib/                      # share, story-nav, mock-data, utils
└── types/news.ts             # NewsItem, PAGE_SIZE, fuentes y filtros de fecha
api/hn_app/                   # Backend Python de producción (FastAPI)
public/                       # sw.js, offline.html, favicon e íconos PWA
```
