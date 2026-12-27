# Branching and pull requests

Atenza uses branches so unfinished work can be tested before it affects real users.

## Branch roles

```mermaid
flowchart LR
  Work[Jairus / Jan / JD branch] --> PR[Pull request]
  PR --> Staging[staging]
  Staging -->|lead verifies| Main[main]
  Main --> Prod[Production deploy]
```

| Branch | Purpose |
|---|---|
| `main` | Production-ready history. Protected; only STR4T-coder merges/pushes. |
| `staging` | Integration/testing branch. Protected; only STR4T-coder merges/pushes. |
| `Jairus`, `Jan`, `JD` | Personal developer branches created from `staging`. |
| `docs/*`, `feat/*`, `fix/*` | Short-lived task branches when needed. |

## Daily workflow

```powershell
git fetch origin
git switch Jairus          # or Jan / JD
git merge --ff-only origin/staging
# make a small focused change
git status
```

Run checks (see [Testing](../operations/TESTING.md)), then commit:

```powershell
git add <files>
git commit -m "feat(frontend): improve preview nav focus state"
git push -u origin Jairus
```

Open a pull request **into `staging`**. Do not open feature PRs directly to `main`.

## Pull request rules

- One focused problem per PR.
- Link the issue (`Refs #15` or `Fixes #15`).
- Include what changed, how you tested, screenshots for UI changes, and risks.
- CI must pass (`frontend`, `backend`, `python` checks as applicable).
- Resolve review conversations.
- STR4T-coder reviews and merges.

## Syncing after staging changes

After your PR is merged or when staging moves ahead:

```powershell
git fetch origin
git switch Jairus
git merge --ff-only origin/staging
git push origin Jairus
```

If fast-forward fails, ask the lead before rebasing/merging complex history.

## Release flow (lead)

- Merge reviewed work into `staging`.
- Verify on the staging deployment with synthetic data.
- Open a PR from `staging` to `main` only for approved, tested changes.
- Production deploys from `main` after checks pass.

Never force-push protected branches. Never test unfinished features on production.
