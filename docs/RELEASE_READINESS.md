# Database release readiness

Run the commands below from `frontend/` with Node 22 and PostgreSQL 18 tools on PATH. The release workflow never applies migrations. The database owner controls all schema and registry writes.

## Rollout

1. Review the changed inventory and run `node scripts/test-release.mjs` in the proposed checkout. Run `node scripts/test-organization-concurrency.mjs` to test the complete fresh installer. Both commands use disposable loopback clusters. Never apply the fresh installer to an existing database.
2. Before merging to staging, provision a separate restricted reader for each approved target. Run the reporting command below on staging from a protected checkout. A database without 045 has no registry and will report blockers. Compare against the release files and check the existing migration history before applying anything. Missing evidence can also mean an object was customized or later replaced.
3. On staging only, after 044, apply `supabase/migrations/045_release_readiness.sql`. Review the reader grants below. Generate the baseline SQL locally with `node scripts/release/check.mjs baseline` and save its stdout as UTF-8 outside the repository. Inspect it, then run it as database owner against the intended staging project. It compares the complete live catalog to the reviewed reference before writing. If it fails, stop and reconcile differences. It does not infer historical dates. Baseline rows have a verification time and a null application time.
4. Verify the staging report again and run `node scripts/release/check.mjs verify staging`. Require a green result before merging. Push deployments enforce verification before either Cloudflare job. A missing password, invalid TLS certificate, connection failure, unexpected object or mismatch blocks deployment. Pull requests need no live secrets.
5. Use the manual **Database readiness** workflow from an approved branch to compare both environments against one commit. Each protected job gets only its own credentials. Reports appear in the run summary and seven-day artifacts. Production needs separate authorization for setup, repairs, migrations and baseline recording. Preserve the existing staging promotion checks. Never temporarily disable verification to release.

## Reader setup

Use an independently generated password per project. Create the role through a trusted database administration session. Set its password using a secure prompt such as `\password atenza_release_reader` in psql. Never put the password in the script, repository or workflow logs.

```sql
create role atenza_release_reader login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
alter role atenza_release_reader set default_transaction_read_only = on;
alter role atenza_release_reader set statement_timeout = '30s';
-- After migration 045
grant usage on schema atenza_release to atenza_release_reader;
grant execute on function atenza_release.records() to atenza_release_reader;
```

Do not assign application roles or table privileges. Review inherited PUBLIC grants. Keep the private schema out of the Data API. The verifier reads PostgreSQL catalogs and a function returning only registry fingerprints. It runs a read-only transaction with TLS hostname verification. The Super Admin page at `/super-admin/readiness` checks the active platform administrator in SQL and returns sanitized information for the connected project only.

Configure GitHub environments `staging` and `production` with separate secrets `READINESS_PASSWORD` and `READINESS_CA` (trusted CA certificate chain in PEM format). Set `STAGING_SUPABASE_URL` in staging, using the project HTTPS origin without a trailing slash. The production origin is pinned in CI. If direct database connectivity is unavailable, set the environment variable `READINESS_POOLER` to the corresponding Supabase session pooler hostname, port 5432. Restrict deployment branches and reviewers for each environment.

For local reporting inject `PROJECT_URL`, `READER_PASSWORD`, `READER_CA` and optional `READER_POOLER` from a trusted secret manager. Run `node scripts/release/check.mjs report staging` or use the production target with its own credentials. Report mode writes sanitized JSON and Markdown in the working directory. Verify mode also exits nonzero on failure. Reports exclude SQL definitions, database errors, credentials and application records.

## Interpreting findings

- Critical findings include missing verification, modified functions, trigger changes and access control drift. Inspect the affected migration and current effective permissions first.
- High findings include missing registry evidence, changed checksums and unmanaged objects. Compare with a known release and restore trusted history before proceeding.
- Medium findings include index drift. Check validity and definitions before rebuilding.
- Informational results require no action. All other findings block release.

The manifest follows `supabase/fresh/chain.mjs`, including base tables, both 009 files, 016b and the fresh installation grants. There is no 020 file in this chain. Expected definitions come from the final schema. Fully superseded steps use their surviving replacements. Baseline evidence verifies schema compatibility only. Data backfills and historical execution require separate operational evidence. PostgreSQL versions, local grants and custom objects can cause differences. Investigate them instead of copying fingerprints from a failing environment.

## Adding migrations

Append the new file to the chain, define its prerequisites in application order, and include regression tests. Run `node scripts/test-release.mjs --generate` against the disposable cluster. Review and commit both `supabase/checks/release.json` and `src/features/release-readiness/coverage.json`. Explicitly define evidence for a step with no surviving object changes. CI checks every file, checksum, prerequisite and final fingerprint. Do not edit deployed migration files. After an authorized manual upgrade, regenerate and review the baseline SQL against the new release. It preserves previously recorded application times and refuses changed historical checksums. Fresh installs record application time in the same transaction as schema creation.

## Administrator provisioning after 046

Pause new administrator creation during rollout. Apply 046 after 045 on staging, then generate and review the updated baseline as described above. No Worker change is required. Test one generated address and one custom address. Check that each reservation returns the same profile on retry and has exactly one active administrator membership.

Migration 046 handles both an initial Auth insert and the later server-managed metadata update. It does not bulk-activate older accounts. For a previously interrupted request, a database owner can inspect candidates with this read-only query.

```sql
select r.org_id, r.login, r.request, a.id as identity_id
from atenza_reviews.admin_requests r
join auth.users a on a.raw_app_meta_data->>'atenza_admin_request' = r.request::text
  and lower(a.email) = lower(r.email)
where r.profile is null and not r.cancelled and a.email_confirmed_at is not null
  and not exists (select from public.users u where u.auth_user_id = a.id::text);
```

Confirm the original administrator still intends to grant this person access to that organization. For one approved pair, the database owner can run the following statement with the reviewed UUIDs. This grants administrator access and records the provisioning event. Never match by email alone or modify Auth metadata to force a match.

```sql
select atenza_reviews.link_reserved_admin('<request UUID>'::uuid, '<identity UUID>'::uuid);
```

Verify the returned profile in the organization console. If there is no match or a check fails, stop and review the identity and reservation separately. Do not create another account or retry with a different identity.
