# Where to make a change

Use a branch synced from `staging`. The default branch can lack experimental modules.

| Path | Responsibility |
|---|---|
| `frontend/src/pages/index.astro` → `frontend/src/App.tsx` | HTML shell, PWA entry and React routes |
| `frontend/src/components/`, `views/`, `context/` | Shared controls, screens and authenticated session |
| `frontend/src/lib/` | Supabase, API, role helpers, UI presets, QR, IndexedDB and Vitest tests |
| `frontend/src/preview/` | Staging-only role simulator and its local styles |
| `frontend/supabase/migrations/`, `fresh/` | Database changes and fresh setup files |
| `backend/src/index.ts`, `backend/src/lib/`, `backend/test/` | Worker routes, validation, service clients and tests |
| `shared/ledger.ts` | Staging finance rules used by both browser samples and Worker |
| `.github/` | Issue forms, PR template and Actions workflows |
| `app/`, `android/` | Android Gradle module, wrapper manifest and Android documentation |
| `app.py`, `templates/`, `static/` | Legacy Flask app and reference assets |

To change scan feedback, start with `ScanPage.tsx`. To change acceptance criteria for scans, trace the SQL and involve the lead. Never edit compiled `dist` files.
