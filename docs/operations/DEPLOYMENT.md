# Deployment

Atenza deploys through GitHub Actions with protected branches. Only STR4T-coder merges/deploys releases.

## Environments

| Environment | Web | API | Database |
|---|---|---|---|
| Production | `https://digits-attendance.pages.dev/` | `atenza-api` Worker | Supabase `wtipcfahcisbbifqtowl` |
| Staging | `https://atenza-staging.pages.dev/` | `atenza-api-test` Worker | Supabase `dvnsnsfcltfoysfslxnu` |

Staging and production must use separate DBs, Workers, and credentials.

## Release flow

```mermaid
flowchart TD
  Dev[Developer PR to staging] --> CI[CI checks]
  CI --> Merge[Lead merges to staging]
  Merge --> StagingDeploy[Staging Pages/Worker deploy]
  StagingDeploy --> Verify[Manual synthetic verification]
  Verify --> MainPR[PR staging -> main]
  MainPR --> MainCI[CI + release-check]
  MainCI --> ProdDeploy[Production deploy]
```

## CI/CD behavior

- PRs/pushes run frontend/backend/python checks.
- Push to `staging` deploys staging after checks (gated).
- Push to `main` runs release-check and requires staging-equivalent tested state before production deploy.
- Production release-check verifies staging tip/CI status and matching tree before promoting.

## Manual deploy commands (reference)

Frontend build:

```powershell
npm.cmd ci --prefix frontend
npm.cmd run build --prefix frontend
```

Worker deploy:

```powershell
npm.cmd ci --prefix backend
npm.cmd run deploy --prefix backend
```

Real deployments should go through CI/secrets, not personal ad-hoc publishes.

## Secrets and config

- Pages/Worker secrets live in Cloudflare/GitHub environment settings.
- Never put service-role keys in frontend `VITE_*` vars.
- Required Worker secrets include `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.
- Set `ALLOWED_ORIGINS` to exact site origins.

## Database migrations

- Apply migrations to staging DB first.
- Verify app behavior on staging.
- Apply same migration to production only as part of an approved release.
- Track which migrations are applied (especially 026-028 for finance rollout).

## Rollback mindset

- Prefer fixing forward with a small PR.
- Do not revert data-destructive migrations blindly.
- If a release breaks a critical workflow, disable/flag the feature where possible and protect records first.