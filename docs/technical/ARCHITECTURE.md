# Architecture

Atenza is a web-first system with a trusted database boundary and a small privileged API.

## High-level view

```mermaid
flowchart TB
  subgraph Client[Browser / PWA]
    UI[Astro shell + React app]
    IDB[IndexedDB offline queue]
  end
  subgraph Cloudflare
    Pages[Cloudflare Pages\nfrontend/dist]
    Worker[Cloudflare Worker\nHono API]
  end
  subgraph Supabase
    Auth[Supabase Auth]
    DB[(PostgreSQL + RLS + RPCs)]
  end

  UI -->|static assets| Pages
  UI -->|sign in/session| Auth
  UI -->|PostgREST/RPC with JWT| DB
  UI -->|privileged API calls| Worker
  Worker -->|verify JWT / service-role ops| Auth
  Worker -->|RPC / admin DB ops| DB
  UI <-->|queue/replay scans| IDB
```

## Main pieces

| Piece | Role | Status |
|---|---|---|
| `frontend/` | Main user interface (Astro + React). Talks directly to Supabase for normal data. | Production + staging features |
| `backend/` | Hono Worker for health, Android asset links, scan proxy, admin deletion, finance endpoint. | Production/staging API surface |
| Supabase | Auth, Postgres data, RLS policies, SECURITY DEFINER RPCs. | Source of truth |
| `shared/ledger.ts` | Shared finance rules used by frontend and backend. | Staging/testing finance work |
| `app.py` + templates/static | Legacy Flask UI/server. | Reference only; not target deploy |

## Trust boundaries

- **Browser**: never receives service-role key. `VITE_*` values are public.
- **Supabase RLS/RPCs**: enforce who can read/write. Frontend requests carry the user JWT.
- **Worker**: verifies caller JWT, re-checks admin permissions where needed, uses service-role key only server-side.
- **Organization scope**: access is evaluated against active org/membership/roles; do not rely on UI hiding alone.

## Attendance write path (critical)

```mermaid
sequenceDiagram
  participant Officer as Officer device
  participant UI as Scan UI
  participant IDB as IndexedDB
  participant API as Worker /api/scan-qr
  participant DB as Supabase record_scan RPC

  Officer->>UI: Scan QR
  UI->>UI: Validate payload + 3s cooldown
  alt online
    UI->>API: POST /api/scan-qr (JWT)
    API->>DB: record_scan(...)
    DB-->>API: result
    API-->>UI: success/duplicate/error
  else offline/fetch fails
    UI->>IDB: queue scan with original timestamp
    IDB-->>UI: queued
  end
  UI->>API: replay batch when back online
  API->>DB: record_scan(...) per item
```

Rules: only the audited `record_scan` RPC writes attendance scans; offline replay keeps original scan time; duplicates/conflicts are reviewed, not silently dropped.

## Finance (staging/testing)

- Phase 1/2 use Supabase tables/RPCs for semesters/enrollments/assessments.
- Phase 3-10 uses shared ledger rules and a worker endpoint (`POST /api/finance`) plus staging UI (`/finance`, `/finance/test`).
- Migration `028_finance_ledger.sql` must be applied before signed-in ledger workflows are trusted.

## Deployments

- Cloudflare Pages serves `frontend/dist`.
- Cloudflare Workers serves `backend` (`wrangler deploy`).
- GitHub Actions runs CI and gated deploys (see [Deployment](../operations/DEPLOYMENT.md)).