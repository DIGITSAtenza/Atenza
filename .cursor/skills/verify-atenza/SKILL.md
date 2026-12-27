---
name: verify-atenza
description: Drive Atenza's Astro/React web UI after attendance, enrollment, payment or clearance changes. Verify visible behavior and side effects with Playwright evidence.
---

Read [the feature map](features/README.md) first. Test the browser application under `frontend/`. The Hono Worker, Supabase, Android wrapper and legacy Flask are separate boundaries.

## Launch

From the repo root, use Node 22 and installed Microsoft Edge. In a clean checkout install frontend dependencies with `npm.cmd ci --prefix frontend`. Install the isolated harness once:

```powershell
npm.cmd install --prefix "$env:TEMP/opencode/atenza-browser" --ignore-scripts --no-audit --no-fund playwright-core@1.56.1
node .cursor/skills/verify-atenza/verify.mjs
```

The command builds the current source via Astro with `VITE_FINANCE_FOUNDATIONS=true`, loopback-only dummy Supabase settings and no API base. A Vite SPA preview handles direct navigation to `/finance/test` (Astro dev on 4321 can return 404 on a deep link). `sampleBook()` supplies synthetic profiles and obligations; no DB, migrations, credentials or sign-in needed. Each run owns an ephemeral loopback listener, temporary build and fresh browser context. Serialize builds per checkout because Astro shares generated files. Use separate worktrees for concurrent builds. Never drive an existing browser profile.

## Doctor

```powershell
node .cursor/skills/verify-atenza/verify.mjs doctor
```

This runs the same read-only preflight as every journey on its own fresh instance. Require `READY` with the owned URL and build hash: the response must match the built HTML and the browser must show Finance test desk, the Treasurer, Ana Santos and her ₱200 opening balance. A reachable port alone is insufficient. On failure inspect the evidence before retrying.

## Drive

The default command performs the complete cash → receipt → release → reset journey. For other tasks use the exact selectors and prerequisites in [features](features/README.md). Exercise every mapped entry point relevant to the claim. Drive via visible controls and native dialogs, not component state, API injection or seeded browser storage. Report missing fixtures as blocked, never as passes.

Authenticated features require an approved, disposable staging account and a separate fresh browser context on `https://atenza-staging.pages.dev`. Confirm staging project `dvnsnsfcltfoysfslxnu` and test Worker, matching staging build, organization, active account and role before writes. Use only synthetic data. The existing `frontend/scripts/smoke-*.mjs` and `verify-rls.mjs` scripts can write database rows; they are not the default harness. Never use root `.env` for this run.

## Evidence

Find `EVIDENCE` in stdout. Each run gets a unique folder under `$env:TEMP/opencode/atenza-evidence`. Keep screenshots before and after actions, dialog text, build identity, URL, network methods/paths, errors and outcome in `proof.json` alongside the images. The helper blocks external requests and service workers, rejects unexpected writes and verifies reset by reloading. No authentication, storage APIs, PWA replay, real money or database persistence is proved by the sample. For staging, capture redacted screenshots and verify the corresponding independent readback after reload. Omit tokens, evidence images and personal data from logs.

## Cleanup

The helper closes its own browser and preview and removes only its scratch build in `finally`, including after failure. Check for `CLEAN` and inspect the retained proof. Do not terminate by process name. For manual staging journeys close only the disposable context, record fixture IDs and remove only explicitly disposable records through allowed workflows; preserve financial history and queued scans.

## Helpers

`node .cursor/skills/verify-atenza/verify.mjs` runs all local steps; append `doctor` for preflight alone. Set `ATENZA_BROWSER` to a local Chromium executable path if Edge is unavailable. Exit code 0 plus `PASS` indicates success. Keep results scoped to the journeys actually executed.
