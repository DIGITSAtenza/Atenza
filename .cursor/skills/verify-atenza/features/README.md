# Atenza verification map

Use the [launch and isolation instructions](../SKILL.md) first. Local runs start as Treasurer with fresh synthetic data. Keep the same page between role switches. Reload resets everything.

| Journey | Environment | Proof |
|---|---|---|
| [Collect and verify cash](payments.md) | Local, automated | Receipt, split amounts and student balance |
| [Release clearance](clearance.md) | Local, automated after cash | Secretary sees eligibility and release state; reload resets |
| [Semester enrollment](enrollment.md) | Authenticated staging | Dates, membership count and role restriction |
| [Attendance](attendance.md) | Authenticated staging | Cooldown, queue, replay and deduplication |

These are independent coverage claims. The local helper does not cover staging-only journeys. Keep this index and each entry point current as navigation evolves.
