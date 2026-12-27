# Critical workflows

These workflows must keep working. Test them before and after related changes.

## 1. Sign-in and profile linking

- User signs in with Supabase Auth.
- App loads profile/roles and routes by permission.
- Registration/linking must not create duplicate ownership of one profile.

Risk if broken: wrong person sees wrong data; blocked access.

## 2. QR attendance scan

- Officer selects correct event and session.
- QR payload is validated.
- Scan is recorded through `record_scan` RPC.
- UI enforces 3-second cooldown and shows clear result.

Risk if broken: false attendance, missing attendance, duplicate records.

## 3. Offline queue and replay

- If offline/fetch fails, scan is stored locally with original timestamp.
- Replay sends queued scans through `/api/scan-qr/batch` -> `record_scan`.
- Duplicates/conflicts go to review, not silent loss.

Risk if broken: lost event evidence or double counting.

## 4. Attendance summary and sanctions

- Session-aware summary computes AM/PM/overall status.
- Sanctions are based on attendance rules and admin review.
- Finance payments do not erase attendance facts.

Risk if broken: unfair penalties or incorrect records.

## 5. Role and organization boundaries

- Active org + membership + roles determine access.
- Admin/officer/representative/student routes and actions differ.
- Worker and RLS must both enforce permissions.

Risk if broken: privilege escalation or cross-org data exposure.

## 6. Finance collection and clearance (staging/testing)

- Assessments/dues are tracked separately from attendance sanctions.
- Pending remittance is visible but not cleared.
- Verification/custody/adjustments require correct roles and audit trail.

Risk if broken: financial disputes, missing money trail, false clearance.

## Pre-PR checklist for critical areas

- Identify which workflow your change touches.
- Run relevant automated tests.
- Do a manual synthetic-data run of the happy path and one failure path.
- Confirm errors are visible and safe.
- Document any limitation in the PR.