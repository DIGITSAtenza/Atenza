# Cash collection and receipt

## Sub-features

Review a student's required total, allocate one cash payment across eligible items, and inspect the receipt from Activity.

## How to get to it (user POV)

Open `/finance/test` directly. On authenticated staging the Finance page also links to the same demo via **Try sample data**. The signed-in **Payments and clearance** desk is a separate persistent flow.

## Driving it with Playwright

Run `node .cursor/skills/verify-atenza/verify.mjs`. Require Treasurer `9999004` in **Act as** and Ana Santos `9999001` in **Account**. Fill **Cash tendered (₱)** with `200`. Accept **Confirm cash received** only after checking the dialog names Ana and ₱200. Verify zero required, financial clearance and one **Receipt** in **Activity**. Inspect Membership ₱50, IT Week ₱100 and Orientation absence ₱50. Outreach must be excluded. Switch to Ana and verify her own cleared balance.

## Gotchas

Do not reload between actions. A different opening total or missing Treasurer means the fixture changed. No receipt or additional charge means failure. Explicitly verify the authenticated entry separately when changing its link.
