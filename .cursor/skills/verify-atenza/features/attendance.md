# Attendance and offline replay

## Sub-features

Record one valid scan, observe the three-second cooldown and verify duplicate suppression after reconnecting.

## How to get to it (user POV)

On isolated staging use the dashboard **Scan QR** shortcut or open `/scan` as an authorized officer. A representative entering `/officer` should reach the scanner. Review pending records via `/offline`.

## Driving it with Playwright

Require a synthetic student with a seven-digit ID, a fresh event open today in Philippine time and an active session. Wait for **QR scanner**, select `#scan-event` and `#scan-session-type`. Enable offline mode, set `context.setOffline(true)`, fill `#manualStudentId` and submit its form using Enter. Capture the offline outcome, visible countdown and input lock until ready. Restore connectivity in `finally`. Check `/offline` and recent scan history until the queued item is acknowledged. Repeat the ID and verify duplicate feedback and exactly one persisted attendance row for student, event, local date and session in the authorized event report after reload.

## Gotchas

Without a current session, officer, synthetic ID and empty test queue this test is blocked. Manual entry does not establish camera support: for camera changes also scan a real synthetic QR and repeat the readback. Do not clear the context while pending scans remain.
