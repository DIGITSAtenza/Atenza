# Clearance release

## Sub-features

Verify a designated secretary can release a cleared student's paper exactly once without seeing financial details.

## How to get to it (user POV)

Use `/finance/test` → **Act as** → Secretary → **Accounts**. Select Ana via **Account**. On staging use an assigned officer in `/finance/desk` through **My payments** or **Payments and clearance**.

## Driving it with Playwright

The default helper uses the [cash journey](payments.md), then selects Secretary `9999006` and Ana `9999001`. Confirm **Financially cleared** without amounts. Accept **Confirm paper released** for Ana and `2026 first`. Expect **Paper released** and a disabled button. Switch back to Ana and check release visibility. Reload the demo and verify the original ₱200 and unreleased status return.

## Gotchas

The sample secretary is preassigned. No grant or unresolved obligations block release. A live release persists; never reset a live release to mimic the sample.
