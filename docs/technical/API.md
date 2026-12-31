# API

Atenza has two API layers:

1. **Supabase (primary app data path)** — frontend uses Supabase Auth/PostgREST/RPCs directly.
2. **Hono Worker (`backend/`)** — small trusted endpoints for special operations.

## Worker endpoints

Base URL examples:
- Local: `http://localhost:8787`
- Staging: configured via `VITE_API_BASE`
- Production: configured via `VITE_API_BASE`

| Method | Path | Auth | Purpose | Status |
|---|---|---:|---|---|
| GET | `/` | No | Service name/health hint | Active |
| GET | `/health` | No | Liveness check | Active |
| GET | `/.well-known/assetlinks.json` | No | Android TWA domain verification | Active |
| GET | `/api/me` | Bearer JWT | Current auth user + admin flag | Active |
| POST | `/api/scan-qr` | Bearer JWT | Validate scan payload and call `record_scan` RPC | Active |
| POST | `/api/scan-qr/batch` | Bearer JWT | Replay offline scans through `record_scan` RPC | Active |
| POST | `/api/admin/users/:id/delete` | Bearer JWT + admin | Delete profile and Supabase Auth identity | Active |
| POST | `/api/finance` | Bearer JWT | Finance ledger command endpoint (staging workflow) | Staging/testing |
| POST | `/api/super-admin/orgs/:orgId/admins` | Bearer JWT + super-admin | Create org admin (legacy path retained) | Present; use carefully |

## Scan API contract (important)

`POST /api/scan-qr` JSON body:

```json
{
  "qr_data": "{\"studentId\":\"2024001\",\"eventId\":\"EVT-...\",\"name\":\"...\"}",
  "event_id": "EVT-...",
  "session_type": "am_in",
  "scan_time": "2026-05-13T08:00:00.000Z"
}
```

Rules:
- `qr_data` and `event_id` are required.
- `session_type` must be one of `am_in`, `am_out`, `pm_in`, `pm_out`.
- QR `studentId` must match expected format and QR event must match selected event.
- Worker passes scan to `record_scan` RPC; it does not insert attendance directly.

`POST /api/scan-qr/batch` accepts `{ "scans": [ ...same shape... ] }` (up to 45 scans per request to stay safely within the Worker subrequest limit) and returns per-item results. Over-limit requests return HTTP `400` with `{ "error": "At most 45 scans per batch", "max_batch_size": 45 }`.

## Error behavior

- Validation errors return 400.
- Unauthorized/forbidden return 401/403.
- Scan conflicts may return structured 409-style error payloads (e.g., duplicate/review cases) for the offline queue to interpret.

## Environment variables

Frontend:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_API_BASE` (optional)

Worker (`backend/.dev.vars` / secrets):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (secret)
- `ALLOWED_ORIGINS`
- `ANDROID_PACKAGE_NAME` / `ANDROID_SHA256_CERT_FINGERPRINT` (optional)

## Supabase RPCs (examples)

The app also relies on database RPCs such as `record_scan`, `claim_profile`, `register_student`, role/finance functions, etc. See migrations and [Database](DATABASE.md) before changing RPC assumptions.