# Feature status

| State | Area | Where to verify |
|---|---|---|
| Production | Registration, linking, organization membership, role-aware navigation | `/login`, `/link-profile`, `/settings` |
| Production | Events, QR generation, scanning and offline recovery | `/events`, `/my-qr`, `/scan`, `/offline` |
| Production | Announcements, sanctions and analytics | `/announcements`, `/sanctions`, `/analytics` |
| Staging | Semester enrollment and assessment campaigns | `/admin`, `/finance`; feature flag and migrations 026–027 |
| Testing | Collections, balances, adjustments, clearance, reports and imports | `/finance/test` for simulation; `/finance/desk` requires verified migration 028 and Worker access |
| Prototype | Responsive shell, campus feed, nine simulated roles, sample ID and scanner | `/preview/` on staging |
| Planned integration | Production feed, permanent QR identity, social features and expanded notifications | [Redesign blueprint](ATENZA_UI_UX_MASTER_BLUEPRINT.md) |

The [finance blueprint](FINANCE_AND_CLEARANCE.md) is a policy reference. A successful sample is not proof of payment persistence or production availability. Update this table when a release is verified.
