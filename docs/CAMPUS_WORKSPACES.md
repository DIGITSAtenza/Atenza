# Campus workspaces — staging guide

Use the **staging** Supabase project `dvnsnsfcltfoysfslxnu` and synthetic records only. The migrations are manual. Verify that 025 through 028 have been applied, including the finance ledger. In the staging SQL editor, run the following files from `frontend/supabase/migrations` in order, one at a time. Stop if a step fails.

1. `029_station_verification.sql` adds attendance mode, actual completion time and scanner metadata. It checks the existing `record_scan` definition before updating it. Fast mode is the default. Manual reasons use the existing note parameter; administrator review notes remain separate.
2. `030_attendance_cases.sql` adds private case histories and evidence, the review RPC, and a hold on new sanctions during review. For events completed before migration, deadlines use the event date. Administrators can reopen the window with a reason.
3. `031_review_clearance.sql` requires 028. It blocks journal paper releases for the affected student and semester while a case or reconciliation is pending. The ledger's financial eligibility indicator describes finances only.
4. `032_attendance_stations.sql` adds station names, reports, locks and device incident notifications. Refresh operator devices after migration or a change of event mode.
5. `033_attendance_release_guards.sql` requires all four previous steps. It preserves approved overall marks during recalculation, includes attendance holds in the finance snapshot and enforces station locks inside `record_scan`. Deploy the matching Worker and frontend after applying this migration. Refresh any open finance desk before release.
6. `034_non_digits_clearance.sql` requires 028. It allows regular semesters in non-DIGITS organizations to finalize clearance without requiring a DIGITS membership fee campaign.
7. `035_event_creation.sql` updates `create_event` to require at least one session and strictly increasing times across all enabled sessions. Existing events and the attendance scanner are unchanged.
8. `036_event_lifecycle.sql` requires 029, 030 and 035. It adds `transition_event` for audited, org-scoped status transitions with expected-status concurrency checks, Manila-date start gating and required reasons for cancel, reopen and restore; blocks direct client `INSERT`/`UPDATE` writes on `public.events` and non-`upcoming` `create_event` bypasses; and preserves original `completed_at` timestamps (including legacy null-timestamp correction deadlines) across reopen and recompletion. Existing events, attendance records, the scanner and event deletion are unchanged.
9. Apply `037_p0_access_hardening.sql` followed by `038_p1_integrity_fixes.sql`.
10. Apply `039_attendance_reporting.sql` before deploying the reporting UI. Verify CSV and print from Management, Archive, Event Details and Analytics. Check that older files still download and new entries regenerate from current records. Print history means the browser received a print request. It cannot confirm whether the user saved a PDF. The export fixes the highest eligible ID and checks the row count. Changes to existing records during retrieval can still appear in later batches.
11. Apply `040_attendance_reviews.sql` after 039 and deploy the matching UI. Refresh open reviewer tabs before making decisions. Existing cases start at version zero. Older clients cannot update existing cases without a version. The private receipts table holds only request, actor, event and organization IDs. An interrupted submission checks its receipt before retrying. Drafts and attached files stay in memory until discarded, submitted, signed out, switched to another organization or reloaded.
12. Apply `041_sanctions.sql` after 040 and deploy the matching UI. Previous clients cannot generate sanctions after the old RPC grant is revoked. Preview a completed event with an unresolved review and verify deferred counts before confirming. Treasury records cash through the enabled Finance Worker. Reversals and refunds use Finance endorsement and approval. For payments split across debts, use the Finance desk to review the whole transaction. Confirm a legacy refund only after independently verifying the external refund reference. No money moves when recording reconciliation.
13. Apply `042_attendance_stations.sql` after 041 before deploying the station monitor. On staging, verify the same operator on two devices, lock and unlock both from the monitor, and check that pending scans survive a confirmed switch or close. Verify offline capture after online registration and confirm that only administrators can resolve incidents.
14. Pause administrator provisioning during rollout. Apply `043_organization_administration.sql` after 042, deploy the Worker, then deploy the console. The Auth insert trigger uses server-managed app metadata and requires the existing profile membership trigger. On staging, check ordinary sign-up and one administrator login, then confirm exactly one active membership and one provision entry. For an interrupted request, refresh activity before retrying with unchanged details. Cancel abandoned reservations before restarting. A cancelled request cannot complete. Older consoles cannot change memberships after migration.
15. Apply `044_student_import.sql` after 043 before deploying the import page. The old bulk import RPC loses browser access. Smoke-test a CSV and a single-sheet Excel roster on staging. Check that duplicates are skipped, existing memberships stay unchanged, and only selected matches with a confirmed email and matching name and ID join as regular members. Retry an interrupted submission before leaving the page. History retains the filename, administrator, counts, request fingerprint and row outcomes. Use filenames without personal information. Download corrections before leaving the page.
16. Follow [Database release readiness](RELEASE_READINESS.md) before merging the release gate. Apply 045 after 044 and verify the reviewed registry baseline and protected reader on staging. Production requires separate approval.
17. Apply `047_student_onboarding.sql` after 046 and refresh the verified baseline using [release readiness](RELEASE_READINESS.md). Coordinate the UI release with the migration because older registration and linking RPCs lose browser access. See [student onboarding](STUDENT_ONBOARDING.md) for verification and recovery.

Run `frontend/supabase/checks/attendance_release_inventory.sql` in the SQL editor before and after the migration. Confirm the project ID in the dashboard first. It checks database definitions without reading student records. Investigate missing checks before proceeding. Do not rebuild an existing database to resolve a missing check. After 036 all checks should be true.

## What to try

```mermaid
flowchart LR
  E[Events] --> ID[My ID]
  ID --> S[Scan attendance]
  S -->|Fast| Q[Local queue]
  S -->|Verification| C{Confirmed in 15 seconds?}
  C -->|Yes| Q
  C -->|No| D[Discard]
  Q --> R[record_scan]
  R --> H[Attendance history]
  H --> A[Review request]
  A --> B[Decision and audit history]
```

- Student: open an event, enlarge My ID, and download the image. Only the event and date appear beside the code. A legacy QR still encodes identifying details. Check two simultaneous events and an expired link.
- Officer: select the event and AM/PM session. Try a manual entry with a reason. In verification mode, let the prompt expire and check that nothing is recorded. Confirm the next entry. Verify the full three-second cooldown. Disconnect, record a scan and try signing out. Keep the same browser and account to replay it.
- Event manager: configure named stations from event details. Use a second synthetic officer account to test lock/unlock, including reconnect. Reports refresh every 15 seconds. The pending count is device-wide for that officer and organization. A lock pauses new submissions by that operator for this organization and event across devices. Offline captures stay queued. Unlock every locked station for that operator and event, then retry sync. Previously accepted receipts remain valid.
- Event lifecycle: start an upcoming event on its scheduled Manila date, complete it, and reopen or cancel/restore with a reason. Confirm starting an event on a non-scheduled date is blocked, cancelling/reopening/restoring without a trimmed reason is blocked, stale status updates fail with a conflict prompt, non-admin officers cannot transition events, and reopening/recompleting a completed event preserves its original correction deadline.
- Student: open a completed event within seven calendar days and submit a correction with up to three private JPG, PNG or PDF files, 5 MB each. Test upload limits on the actual staging gateway. Review due dates count weekdays. Verify other students cannot see the evidence.
- Secretary: add a private recommendation. President, VP or organization administrator: decide with a reason. An appeal must be made within three calendar days and decided by a different reviewer. Check a mismatch report from the scanner's history. Approval changes the overall classification; the original scan times remain intact.
- Finance: verify that an affected release is held, unrelated payments still work and only finance roles can log a reconciliation outcome. Use the existing approved ledger workflow for any money movement. Closing a review case does not itself refund, waive or credit money.
- Settings: check Profile, Photo, Security and Appearance (System, Light, Dark). Check Administration and Management center at a narrow width and with keyboard navigation.

## Remaining work before release

This staging branch does not complete every design decision. The seven-day offline personal ID cache, revocable tokens, device registration and three-session limit, device-authenticated unlock, inactivity locks, formal station handover and end-of-shift reports, emergency delivery overrides, automatic reviewer reminders, and full financial reconciliation integration remain separate work. The student download is not a revocable device cache. Station status is only as recent as the last report. Verify real camera behavior, private file delivery, offline replay and role isolation on staging before any release decision.
