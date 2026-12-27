# Jan · Events and attendance

After [setup](../development/DEVELOPER_SETUP.md), follow one scan through `frontend/src/views/ScanPage.tsx`, `frontend/src/lib/qr.ts`, `offline.ts` and `useScanCooldown.ts`. Read `backend/src/lib/scan.ts` and the `record_scan` migrations. Learn browser storage, Philippine-local dates and RPCs.

```powershell
git fetch origin
git switch Jan
git merge --ff-only origin/staging
npm.cmd run test --prefix frontend -- offline.test.ts scannerIdentity.test.ts
```

1. [#18 Document the scan lifecycle](https://github.com/DIGITSAtenza/Atenza/issues/18). Distinguish the live scanner from simulation.
2. [#19 Rehearse offline recovery](https://github.com/DIGITSAtenza/Atenza/issues/19). Arrange a synthetic event with the lead. Verify one server record after replay.
3. [#20 Add a regression test](https://github.com/DIGITSAtenza/Atenza/issues/20). Use fake IndexedDB and controlled timestamps. Preserve the visible three-second cooldown.

Ask Jairus about scanner layout and JD about attendance-derived penalties. Run [checks](../operations/TESTING.md), `git push -u origin Jan`, then open a [staging PR](../development/BRANCHING.md).
