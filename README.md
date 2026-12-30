# Atenza · DIGITS attendance and student services

**Open Atenza (production):** <https://digits-attendance.pages.dev/>

**Open Atenza (staging):** <https://atenza-staging.pages.dev/> — integration environment with synthetic test data.

Atenza helps students prove attendance at campus events and helps officers reconcile records when the connection fails. Students present an event QR code. Officers scan it on arrival and departure, then resolve outstanding uploads before assessing sanctions.

**Joining the team? [Start here](docs/START_HERE.md)** · [Jairus — UI/UX](docs/team/JAIRUS.md) · [Jan — attendance](docs/team/JAN.md) · [JD — finance](docs/team/JD.md) · [All documentation](docs/README.md)

| Open | Use it for |
|---|---|
| [Production](https://digits-attendance.pages.dev/) | Official activities; real records. Never run development tests here. |
| [Staging](https://atenza-staging.pages.dev/) | Integration tests with assigned synthetic accounts |
| [Campus feed preview](https://atenza-staging.pages.dev/preview/) | Try phone and desktop layouts, themes and simulated roles with synthetic data |
| [Finance Test Desk](https://atenza-staging.pages.dev/finance/test) | Rehearse collection, verification and clearance; reload resets the example |
| [Production API health](https://atenza-api.russelmarasigan6.workers.dev/health) | Verify the live production Worker API |
| [Staging API health](https://atenza-api-test.russelmarasigan6.workers.dev/health) | Verify the live staging Worker API |
| [Issues](https://github.com/DIGITSAtenza/Atenza/issues) · [Actions](https://github.com/DIGITSAtenza/Atenza/actions) | Choose a task and check pull request results |

## What works today

Production supports account linking, QR attendance, offline recovery, announcements, sanctions and reporting. Signed-in Home uses the campus feed design; staging provides the same design in an interactive preview with synthetic data and simulated roles. The team is testing semester enrollment and finance on `staging`. [Feature status](docs/FEATURES.md) distinguishes live features from experiments and [the roadmap](docs/ROADMAP.md) describes release prerequisites.

### Design preview · synthetic data

![Desktop campus feed with event poster and navigation](docs/images/preview1440.png)

[View the mobile layout](docs/images/preview390.png) · [Review the design decisions](docs/ATENZA_UI_UX_MASTER_BLUEPRINT.md)

## Event-day guide

1. **Student:** sign in, open My QR code, choose the right event, and download the QR before leaving Wi-Fi. Present it at time-in and time-out for each required AM or PM session. Check recent attendance afterward.
2. **Officer:** select the event and session in Philippine time. Allow camera access or use manual entry. Wait for the result and three-second cooldown. A queued scan is stored on this device; it has not yet been confirmed by the server.
3. **Before leaving:** check Scan Reviews on each device. Reconnect with the same browser, officer and organization. Disable manual Offline Mode and use Replay now. Keep unresolved data intact. Send late uploads for administrator review.
4. **Administrator:** resolve attendance discrepancies before generating sanctions. DIGITS assesses ₱50 for a missed or incomplete event. This is separate from the semester fee being tested.

## How it fits together

```mermaid
flowchart LR
  UI[Astro and React on Cloudflare Pages] -->|Auth and scoped requests| DB[Supabase and PostgreSQL]
  UI -->|Privileged actions| API[Hono on Cloudflare Workers]
  API --> DB
  UI -->|Offline attendance| Queue[IndexedDB]
  Queue -->|Replay| UI
```

Read the [architecture](docs/technical/ARCHITECTURE.md) and [source map](docs/PROJECT_STRUCTURE.md) before editing. The Android wrapper has its own host configuration. Flask is historical.

## First contribution

Install Git and the latest Node.js 22 release (at least 22.23.4). Open a new PowerShell window and run the following commands.

```powershell
git clone https://github.com/DIGITSAtenza/Atenza.git
cd Atenza
git fetch origin
# Choose your assigned branch: Jairus, Jan or JD
git switch Jairus
git merge --ff-only origin/staging
npm.cmd ci --prefix frontend
npm.cmd run test --prefix frontend
```

Follow [local setup](docs/development/DEVELOPER_SETUP.md) to launch the app. Submit one focused pull request to `staging`. STR4T-coder reviews and merges after CI. Read [Contributing](CONTRIBUTING.md), [Security](SECURITY.md) and the [release guide](docs/operations/DEPLOYMENT.md).
