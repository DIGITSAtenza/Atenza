# Database

Supabase PostgreSQL is the source of truth for Atenza data and access rules.

## Source of truth

- Migrations: `frontend/supabase/migrations/` (numbered SQL files).
- Fresh-build helper: `frontend/supabase/fresh/build.mjs`.
- Core instruction summary: `AGENTS.md`.

Do not treat local ad-hoc SQL as the schema record. New schema/RPC changes require a migration file.

## Key tables (high level)

| Table | Purpose |
|---|---|
| `users` | App profile (student/admin fields, org linkage, verification). Linked to Supabase Auth via `auth_user_id`. |
| `officer_roles` | Officer/admin role assignments (one active role per user by policy/migration). |
| `events` | Attendance events (`event_id`, dates, status). |
| `attendance` | Scan records (who, event, session, time, scanned_by). |
| `attendance_summary` | Per-student/event computed attendance status. |
| `announcements`, `notifications` | Communication records. |
| `sanctions` | Attendance-related penalty records. |
| `audit_logs`, `report_exports` | Audit/report support tables. |
| `attendance_sync_attempts`, `duplicate_scan_reviews` | Offline sync/review support. |
| `organizations`, `memberships` | Multi-org structure and membership/admin scoping. |
| Finance tables (staging migrations) | Semesters, enrollments, assessments, ledger-related records (026-028). |

## Important migrations (orientation)

| Migration | What it covers |
|---|---|
| 001-008 | Core RLS/functions, admin/bulk flows, announcements/analytics, role access |
| 009-013 | Attendance scan uniqueness/timezone, offline sync, scan owner required, admin deletes, delete event |
| 014-018 | Organization/membership foundations, org-scoped RLS/RPCs, provisioning, event gate tightening |
| 019+ | Sanctions and later attendance/auth improvements |
| 026-028 | Finance foundations, assessments, finance ledger (staging/testing rollout) |

Always check the actual migration file before changing behavior.

## Access control

- RLS is the enforcement boundary.
- SECURITY DEFINER RPCs must re-check permissions.
- Frontend role helpers (`frontend/src/lib/types.ts`) must stay aligned with DB behavior.
- `scanned_by` is required for attendance rows.

## Attendance invariants

- Scans are written through `record_scan` RPC.
- Duplicate protection: unique attendance identity (student/event/session/date).
- Event must be open/valid for scan date (Philippine-local rules).
- Offline replay preserves original scan timestamp.

## Finance invariants (staging/testing)

- Money values are handled as integer centavos in shared ledger logic.
- Pending collections are not the same as verified/cleared.
- No silent deletion/reversal of financial history.
- Signed-in finance workflows depend on migration 028 being applied.

## Working safely

```mermaid
flowchart LR
  Change[Need schema change] --> Migration[New numbered migration]
  Migration --> Review[Lead review]
  Review --> StagingDB[Apply to staging DB]
  StagingDB --> Verify[Run smoke/tests/manual checks]
  Verify --> Prod[Apply to production with release plan]
```

For migration work, coordinate with STR4T-coder. Keep a rollback/repair plan.