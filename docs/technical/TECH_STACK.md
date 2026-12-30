# Tech stack

## Production-facing stack

| Layer | Technology | Notes |
|---|---|---|
| Frontend | Astro 7, React 19, TypeScript | React app mounted as client island (`client:only`). |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`) | Preflight off; shared presets in `frontend/src/lib/ui.ts`. |
| Routing | React Router 7 | SPA routes inside Astro page shell. |
| Data/auth | Supabase JS v2, Supabase Auth, PostgREST, RPCs | Main reads/writes go directly from browser with RLS. |
| Database | PostgreSQL (Supabase) | Migrations in `frontend/supabase/migrations/`. |
| API | Hono 4 on Cloudflare Workers | Privileged/special endpoints only. |
| Hosting | Cloudflare Pages (web), Cloudflare Workers (API) | Staging and production are separate environments. |
| PWA | `vite-plugin-pwa` | Service worker generated at build; offline scan queue uses IndexedDB. |
| Mobile wrapper | Android Trusted Web Activity (TWA) | Root Gradle project (`app/`), docs in `android/`. |

The frontend pins patched selector packages for SVGO 4.1.0 and a patched glob package for Workbox Build 7.4.1 through npm overrides. When upgrading either parent, recheck `npm.cmd audit`, SVG optimization and the generated service worker's offline file list.

## Testing and quality

| Area | Tool |
|---|---|
| Frontend tests | Vitest (`frontend/src/lib/*.test.ts`) |
| Backend tests | Vitest (`backend/test`) |
| Lint | oxlint (frontend + backend) |
| Typecheck | `tsc --noEmit` (frontend/backend) |
| CI | GitHub Actions `.github/workflows/ci.yml` |

## Legacy/reference

| Component | Status |
|---|---|
| Flask `app.py`, Jinja templates, static JS | Legacy/reference only. Do not add new product features there. |
| Render config (`render.yaml`, `build.sh`) | Legacy reference. |

## Practical learning order

1. HTML/CSS/TypeScript basics
2. React components/state/effects
3. Supabase Auth + tables + RLS concepts
4. HTTP APIs (request/response/JWT)
5. SQL migrations and RPCs (with lead review)

See [Developer setup](../development/DEVELOPER_SETUP.md) and [AI development](../development/AI_DEVELOPMENT.md).
