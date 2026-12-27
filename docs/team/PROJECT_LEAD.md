# STR4T-coder · Project lead

Maintain authentication, access control, schema, workflow, deployment and release decisions. Give developers individual synthetic accounts and the least access needed. Check that the [team directory](TEAM.md) still matches GitHub before assigning work.

1. Triage new issues assigned by `.github/workflows/assign-issues.yml`. Confirm scope, owner, acceptance test and due date. Hand off to the relevant developer.
2. Review cross-module impacts and migration strategy before implementation. Require redacted evidence, docs and CI checks. Resolve outstanding conversations.
3. Merge reviewed contributions into `staging` through GitHub. Test the published candidate with synthetic accounts. Keep release evidence in the PR.
4. Follow the [deployment guide](../operations/DEPLOYMENT.md). Only promote approved changes. Use `git fetch origin` and `git diff --stat origin/main...origin/staging` to review scope. Do not force individual developer branches into alignment.

Keep GitHub Issues as the record of work. Configure the organization project **Atenza Development Board** with the stages and fields in the [team guide](TEAM.md) when Projects permission is available.
