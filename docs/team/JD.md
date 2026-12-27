# JD · Finance and reporting

Read the [financial rules](../FINANCE_AND_CLEARANCE.md). Learn integer centavos, authorization and transactional writes. On staging trace `frontend/src/views/FinancePage.tsx`, `LedgerPage.tsx`, `shared/ledger.ts`, `backend/src/index.ts` and migrations 026–028. Confirm event eligibility with Jan and role-specific presentation with Jairus.

```powershell
git fetch origin
git switch JD
git merge --ff-only origin/staging
npm.cmd run test --prefix frontend -- finance.test.ts assessments.test.ts ledger.test.ts
```

1. [#21 Map the finance flow](https://github.com/DIGITSAtenza/Atenza/issues/21). Separate collections, approvals and custody transfers.
2. [#22 Rehearse the ₱200 example](https://github.com/DIGITSAtenza/Atenza/issues/22) in the [sample desk](https://atenza-staging.pages.dev/finance/test). Verify that pending money blocks clearance without prompting duplicate collection.
3. [#23 Add a regression test](https://github.com/DIGITSAtenza/Atenza/issues/23). Prove a rejected action has no side effects.

Run [frontend and Worker checks](../operations/TESTING.md) for shared rules. Use `git push -u origin JD` and open a [staging PR](../development/BRANCHING.md). Never use personal transaction evidence.
