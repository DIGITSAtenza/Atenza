# Development rules

These rules keep student records safe and make collaboration predictable.

## Safety rules

- **No real student data in issues, screenshots, PRs, or chat logs.** Use synthetic names/IDs.
- **No production testing.** Production is `digits-attendance.pages.dev`.
- **No secrets in Git.** `.env`, `.env.local`, `.dev.vars`, keys, and signing files stay local/secret stores.
- **No silent permission changes.** Access control changes must be reviewed by STR4T-coder.
- **No silent financial deletion/reversal.** Finance history must remain auditable.

## Change rules

- Work from an issue with clear acceptance criteria.
- Keep PRs small and focused.
- Preserve critical workflows (see [Critical workflows](../technical/CRITICAL_WORKFLOWS.md)).
- Add/update tests when behavior changes.
- Update docs in the same PR when commands, behavior, status, or setup changes.

## Decision boundaries

| Area | Who decides / reviews |
|---|---|
| Architecture, schema, RLS, auth, releases | STR4T-coder |
| UI layout/copy/components | Jairus (coordinate with Jan/JD for affected flows) |
| Attendance/events/offline scan behavior | Jan (coordinate with JD on sanctions impact) |
| Finance/clearance/reporting rules | JD (coordinate with Jan on attendance inputs) |

## Definition of done

A task is done when:

- the acceptance criteria are met;
- relevant checks pass locally/CI;
- docs/status notes are updated if needed;
- the PR has verification evidence;
- review feedback is addressed;
- STR4T-coder merges to `staging` (or approves the release PR).

## Communication

- Post blockers on the GitHub issue.
- Use a short status note:

```text
Status / branch / PR:
Completed and verified:
Next step:
Blocker or decision needed:
```
