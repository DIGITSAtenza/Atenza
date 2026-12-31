import { baseline, decode, assess, reference, liveQuery, snapshot } from './report.mjs'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { files, migration, read } from '../../supabase/fresh/chain.mjs'

/** @param {(input:string)=>string} sql @param {boolean} generate */
export function replay(sql, generate) {
  const names = ['base.sql', ...files]
  const folder = new URL('../../supabase/migrations/', import.meta.url)
  assert.deepEqual(
    readdirSync(folder)
      .filter((n) => n.endsWith('.sql'))
      .sort(),
    files.filter((n) => n !== 'permissions.sql').sort(),
  )
  const query = read('../migrations/045_release_readiness.sql').split('$inventory$')[1]
  const steps = names.map((name) => (name === 'base.sql' ? read(name) : migration(name)))
  const intermediate =
    "set local search_path=pg_catalog; select 'SNAP'||(" +
    query +
    ')::text; set local search_path=public,pg_catalog;'
  assert.equal(decode(sql(liveQuery)).records.length,0)
  const data = sql(['begin;', ...steps.flatMap((step) => [step, intermediate]), 'commit;'].join('\n'))
  /** @type {Record<string,string>[]} */
  const snapshots = data
    .split(/\r?\n/)
    .filter((line) => line.startsWith('SNAP'))
    .map((line) => JSON.parse(line.slice(4)))
  assert.equal(snapshots.length, names.length)
  const final = snapshots.at(-1)
  // Hosted projects can grant EXECUTE directly to API roles on new public functions.
  const onboardingAccess = sql(`begin;
    drop function public.student_onboarding(text,jsonb);
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    ${migration('047_student_onboarding.sql')}
    ${migration('053_onboarding_email_conflicts.sql')}
    ${migration('054_security_access_hardening.sql')}
    select has_function_privilege('anon', 'public.student_onboarding(text,jsonb)', 'execute'),
           has_function_privilege('authenticated', 'public.student_onboarding(text,jsonb)', 'execute'),
           has_function_privilege('service_role', 'public.student_onboarding(text,jsonb)', 'execute'),
           has_function_privilege('anon', 'public.current_is_management_officer()', 'execute'),
           has_function_privilege('authenticated', 'public.current_is_management_officer()', 'execute'),
           has_function_privilege('service_role', 'public.current_is_management_officer()', 'execute');
    rollback;`)
  assert.equal(onboardingAccess.trim(), 'f|t|f|f|t|f', 'Only authenticated clients should execute student_onboarding and current_is_management_officer')
  /** @type {import('./report.mjs').Entry[]} */
  const entries = names.map((name, index) => ({
    migration: name,
    ordinal: index + 1,
    prerequisite: names[index - 1] ?? null,
    checksum: createHash('sha256')
      .update(read(['base.sql', 'permissions.sql'].includes(name) ? name : '../migrations/' + name))
      .digest('hex'),
    checks: {},
  }))
  for (const key of Object.keys(final).sort()) {
    const index = snapshots.findLastIndex((snap, i) => snap[key] !== snapshots[i - 1]?.[key])
    entries[index].checks[key] = final[key]
  }
  // A fully superseded step inherits the final definitions of its surviving objects.
  for (const [i, row] of entries.entries()) {
    if (Object.keys(row.checks).length) {
      continue
    }
    for (const key of Object.keys(final).sort()) {
      if (snapshots[i][key] && snapshots[i][key] !== snapshots[i - 1]?.[key]) {
        row.checks[key] = final[key]
      }
    }
    if (row.migration.startsWith('003_')) {
      const key = 'column:public.users.password_hash'
      row.checks[key] = final[key]
    }
    if (row.migration === '009_scan_local_timezone.sql') {
      const key = 'function:public.record_scan(text, text, text, text, uuid, integer, integer, text, text)'
      assert.ok(final[key])
      row.checks[key] = final[key]
    }
    assert.ok(Object.keys(row.checks).length, 'Add explicit evidence for ' + row.migration)
  }
  const path = new URL('../../supabase/checks/release.json', import.meta.url)
  if (generate) {
    writeFileSync(path, JSON.stringify(entries, null, 2) + '\n')
  }
  assert.deepEqual(entries, JSON.parse(readFileSync(path, 'utf8')))
  const summary = new URL('../../src/features/release-readiness/coverage.json', import.meta.url)
  const projection = entries.map(({ migration, checksum, prerequisite }) => ({
    migration,
    checksum,
    prerequisite,
  }))
  if (generate) {
    writeFileSync(summary, JSON.stringify(projection, null, 2) + '\n')
  }
  assert.deepEqual(projection, JSON.parse(readFileSync(summary, 'utf8')))
  assert.deepEqual(reference(), entries)
  const status = () => assess(entries, decode(sql(snapshot)))
  assert.equal(status().ready, false)
  assert.throws(() => sql('set role authenticated; select public.release_readiness()'))
  assert.throws(() => sql('set role anon; select atenza_release.records()'))
  sql(baseline(entries, false))
  const uid = '00000000-0000-4000-8000-000000000001'
  sql(`insert into public.users(student_id,first_name,last_name,section,year_level,gender,org_id,auth_user_id,is_active,is_verified,is_admin,is_super_admin)
    values('ADMIN001','Release','Test','N/A','N/A','N/A',1,'${uid}',1,1,1,true)`)
  const provisioning = sql(`
    begin;
    set local role service_role;
    select public.reserve_org_admin('${uid}',1,'00000000-0000-4000-8000-000000000002',
      '{"first":"Test","last":"Admin"}')->>'email';
    reset role;
    insert into auth.users(id,email,raw_app_meta_data)
      values('00000000-0000-4000-8000-000000000003','admin002@digits.edu.ph','{}');
    update auth.users set raw_app_meta_data='{"atenza_admin_request":"00000000-0000-4000-8000-000000000002"}'
      where id='00000000-0000-4000-8000-000000000003';
    update auth.users set email_confirmed_at=now() where id='00000000-0000-4000-8000-000000000003';
    select count(*) from atenza_reviews.admin_requests r join public.memberships m
      on m.user_id=r.profile and m.org_id=r.org_id where m.is_admin and m.status='active';
    rollback;
  `)
  assert.deepEqual(provisioning.trim().split(/\r?\n/), ['admin002@digits.edu.ph', '1'])
  const dashboard = sql(`set role authenticated; set test.uid='${uid}';select public.release_readiness()`)
  assert.ok(!dashboard.includes('function:') && !dashboard.includes('ADMIN001'))
  /** @type {{coverage:{failures:number}[],unexpected:number}} */
  const report = JSON.parse(dashboard)
  assert.equal(report.coverage.length, entries.length)
  assert.equal(report.unexpected, 0)
  assert.ok(report.coverage.every((row) => row.failures === 0))
  assert.equal(sql('select count(*) from atenza_release.registry where applied_at is not null').trim(), '0')
  assert.equal(status().ready, true)
  sql(
    'create role release_reader login; grant usage on schema atenza_release to release_reader; grant execute on function atenza_release.records() to release_reader',
  )
  assert.equal(assess(entries, decode(sql('set role release_reader;' + liveQuery))).ready, true)
  for (const change of [
    'drop function public.release_readiness()',
    'alter table public.users disable row level security',
    'grant update on public.users to authenticated',
    'alter policy users_update on public.users using (true)',
    "update atenza_release.registry set checksum=repeat('0',64) where ordinal=1",
    'alter function public.current_is_admin() volatile',
    'delete from atenza_release.registry where ordinal=2',
  ]) {
    const mutated = sql(
      'begin;' + change + ';' + snapshot.slice(snapshot.indexOf('set local')).replace('commit;', 'rollback;'),
    )
    assert.equal(assess(entries, decode(mutated)).ready, false, change)
  }
  console.log(entries.length, 'steps and', Object.keys(final).length, 'objects verified')
}
