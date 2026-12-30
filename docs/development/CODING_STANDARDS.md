# Coding standards

## General

- Prefer clear, small changes over clever abstractions.
- Match existing patterns in the file you are editing.
- Do not rename/move files unrelated to the task.
- Keep user-facing text clear and beginner-friendly.

## Frontend (Astro/React/TS)

- The frontend uses Astro 7, React 19 islands, TypeScript and Tailwind v4.
- Keep business rules out of presentational components when possible; shared logic belongs in `frontend/src/lib/`.
- Reuse UI presets from `frontend/src/lib/ui.ts`; avoid conflicting utility classes.
- Keep route guards and role checks consistent with `frontend/src/lib/types.ts`.
- Add/update Vitest tests for lib logic (`*.test.ts`).

## Backend (Hono/Workers)

- Validate inputs before calling Supabase.
- Keep service-role usage server-side only.
- Preserve the scan write path: scan routes must go through the audited `record_scan` RPC (do not insert attendance rows directly).
- Add/update Vitest tests in `backend/test/`.

## Database

- Schema changes go in a new numbered migration under `frontend/supabase/migrations/`.
- Make migrations idempotent where practical.
- Never edit historical migrations that have already been applied unless the lead directs a repair strategy.
- Keep RLS/policies/RPC permissions explicit.

## Commits and PRs

- Commit style: `type(scope): short summary` (examples: `feat(frontend): ...`, `fix(attendance): ...`, `docs: ...`).
- One concern per commit when practical.
- PR description must include: issue link, summary, verification, risks/rollback notes.

## Docs

- Update docs when behavior/setup/status changes.
- Mark features as **Production**, **Staging/testing**, **Prototype**, or **Planned**.
- Use synthetic examples only.
