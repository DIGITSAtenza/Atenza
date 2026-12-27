# Testing

Run the smallest relevant checks first, then broader checks before PR.

## Automated checks

### Frontend (most changes)

```powershell
npm.cmd run lint --prefix frontend
npx --no-install --prefix frontend tsc --noEmit -p frontend/tsconfig.json
npm.cmd run test --prefix frontend
npm.cmd run build --prefix frontend
```

### Backend (API/Worker changes)

```powershell
npm.cmd run lint --prefix backend
npm.cmd run typecheck --prefix backend
npm.cmd run test --prefix backend
```

### Python legacy check (CI includes it)

```powershell
python -m py_compile app.py
```

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on pull requests and pushes:
- `frontend`: npm ci, lint, tsc, test, build
- `backend`: npm ci, lint, typecheck, test
- `python`: install requirements, `py_compile app.py`

Staging/main pushes also run gated release/deploy jobs.

## Focused tests by area

| Area | Useful tests/files |
|---|---|
| Offline/replay | `frontend/src/lib/offline.test.ts`, `scannerIdentity.test.ts` |
| QR parsing | `frontend/src/lib/qr.test.ts` |
| Finance/ledger | `frontend/src/lib/finance.test.ts`, `assessments.test.ts`, `ledger.test.ts`, `shared/ledger.ts` |
| Scan API | `backend/test/scan.test.ts` |
| Finance API | `backend/test/finance.test.ts` |

Run a focused test first:

```powershell
npm.cmd run test --prefix frontend -- offline.test.ts
```

## Manual smoke checks (synthetic data only)

Before PR for affected workflows:

- **UI**: load page, keyboard navigation, mobile width, dark/light theme.
- **Attendance**: select event/session, scan or manual entry, observe cooldown/result, check duplicate handling.
- **Offline**: queue a scan offline, reconnect same account, replay, confirm one recorded result.
- **Finance**: use `/finance/test` or staging test accounts; verify pending vs verified vs cleared states.

## Evidence to include in PR

- Commands run and result.
- Screenshots/recording for UI changes (synthetic data).
- Known gaps or risks not covered.