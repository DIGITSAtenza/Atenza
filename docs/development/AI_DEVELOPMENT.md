# Using AI tools safely

AI tools can speed up reading code, drafting tests, and writing docs. They do not replace review, testing, or ownership.

## Allowed / encouraged

- Explain unfamiliar code or errors.
- Draft a small test or documentation update.
- Suggest refactors for code you understand.
- Generate checklists for manual verification.

## Required checks

- Read every line before committing it.
- Run relevant tests/builds.
- Verify file paths, commands, and API names against the real repo.
- Confirm UI claims with screenshots/manual checks.
- Keep changes within the issue scope.

## Never share with AI

- Service-role keys, `.env`/`.dev.vars` secrets, access tokens.
- Real student records, QR payloads, GCash references, emails, or screenshots containing personal data.
- Private security reports.

## Project-specific cautions

- Do not let AI invent new attendance write paths; scans must use the audited `record_scan` flow.
- Do not let AI weaken RLS/role checks.
- Do not accept schema changes without a migration and lead review.
- Do not copy UI that hides permission failures or makes pending money look cleared.

When using AI in a PR, mention what was AI-assisted and what you personally verified.
