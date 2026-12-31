import m055 from '../../supabase/migrations/055_finance_eligible_active_guard.sql?raw'
import m054 from '../../supabase/migrations/054_security_access_hardening.sql?raw'
import m053 from '../../supabase/migrations/053_onboarding_email_conflicts.sql?raw'
import m052 from '../../supabase/migrations/052_analytics_isolation_and_permissions.sql?raw'
import m051 from '../../supabase/migrations/051_announcements_permissions.sql?raw'
import m050 from '../../supabase/migrations/050_organization_workspace.sql?raw'
import m049 from '../../supabase/migrations/049_profile_email_permissions.sql?raw'
import m048 from '../../supabase/migrations/048_release_safeguards.sql?raw'
import { verifyOnboarding } from '../features/student-onboarding/scenarios'
import m047 from '../../supabase/migrations/047_student_onboarding.sql?raw'
import m045 from '../../supabase/migrations/045_release_readiness.sql?raw'
import m046 from '../../supabase/migrations/046_admin_provisioning_metadata.sql?raw'
import m044 from '../../supabase/migrations/044_student_import.sql?raw'
import { verifyImports } from '../features/student-import/scenarios'
import { verifyOrganizations } from '../features/organizations/scenarios'
import m043 from '../../supabase/migrations/043_organization_administration.sql?raw'
import { verifyStations } from '../features/attendance-stations/stationScenarios'
import m042 from '../../supabase/migrations/042_attendance_stations.sql?raw'
import { verifyGeneration, verifyPayments } from '../features/sanctions/scenarios'
import m041 from '../../supabase/migrations/041_sanctions.sql?raw'
import { verifyReviews } from '../features/attendance-reviews/reviewScenarios'
import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'
import base from '../../supabase/fresh/base.sql?raw'
import m001 from '../../supabase/migrations/001_rls_and_functions.sql?raw'
import m002 from '../../supabase/migrations/002_admin_and_bulk.sql?raw'
import m003 from '../../supabase/migrations/003_allow_null_password_hash.sql?raw'
import m004 from '../../supabase/migrations/004_announcements.sql?raw'
import m005 from '../../supabase/migrations/005_analytics.sql?raw'
import m006 from '../../supabase/migrations/006_google_link.sql?raw'
import m007 from '../../supabase/migrations/007_role_access.sql?raw'
import m008 from '../../supabase/migrations/008_one_active_role_per_user.sql?raw'
import m009a from '../../supabase/migrations/009_attendance_scan_unique.sql?raw'
import m009b from '../../supabase/migrations/009_scan_local_timezone.sql?raw'
import m010 from '../../supabase/migrations/010_offline_sync_and_reviews.sql?raw'
import m011 from '../../supabase/migrations/011_scan_owner_required.sql?raw'
import m012 from '../../supabase/migrations/012_admin_bulk_delete.sql?raw'
import m013 from '../../supabase/migrations/013_delete_event.sql?raw'
import m014 from '../../supabase/migrations/014_organizations_foundation.sql?raw'
import m015 from '../../supabase/migrations/015_memberships.sql?raw'
import m016 from '../../supabase/migrations/016_org_scoped_rls.sql?raw'
import m016b from '../../supabase/migrations/016b_org_scope_rpcs.sql?raw'
import m017 from '../../supabase/migrations/017_provisioning.sql?raw'
import m018 from '../../supabase/migrations/018_event_gate_admin_tier.sql?raw'
import m019 from '../../supabase/migrations/019_sanctions.sql?raw'
import m021 from '../../supabase/migrations/021_scan_reconciliation.sql?raw'
import m022 from '../../supabase/migrations/022_officer_role_self_read.sql?raw'
import m023 from '../../supabase/migrations/023_read_indexes.sql?raw'
import m024 from '../../supabase/migrations/024_profile_registration.sql?raw'
import m025 from '../../supabase/migrations/025_scan_codes.sql?raw'
import m026 from '../../supabase/migrations/026_finance_foundations.sql?raw'
import m027 from '../../supabase/migrations/027_finance_assessments.sql?raw'
import m028 from '../../supabase/migrations/028_finance_ledger.sql?raw'
import m029 from '../../supabase/migrations/029_station_verification.sql?raw'
import m030 from '../../supabase/migrations/030_attendance_cases.sql?raw'
import m031 from '../../supabase/migrations/031_review_clearance.sql?raw'
import m032 from '../../supabase/migrations/032_attendance_stations.sql?raw'
import m033 from '../../supabase/migrations/033_attendance_release_guards.sql?raw'
import m034 from '../../supabase/migrations/034_non_digits_clearance.sql?raw'
import m035 from '../../supabase/migrations/035_event_creation.sql?raw'
import m036 from '../../supabase/migrations/036_event_lifecycle.sql?raw'
import m037 from '../../supabase/migrations/037_p0_access_hardening.sql?raw'
import m039 from '../../supabase/migrations/039_attendance_reporting.sql?raw'
import m038 from '../../supabase/migrations/038_p1_integrity_fixes.sql?raw'
import m040 from '../../supabase/migrations/040_attendance_reviews.sql?raw'
import inventory from '../../supabase/checks/attendance_release_inventory.sql?raw'

test('P1 migration chain 001-055 replays cleanly and enforces integrity and security boundaries', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb);
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('test.uid', true), '')::uuid
      $$;
      create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
    `)

    for (const sql of [
      base, m001, m002, m003, m004, m005, m006, m007, m008, m009a, m009b, m010, m011,
      m012, m013, m014, m015, m016, m016b, m017, m018, m019, m021, m022, m023, m024,
      m025, m026, m027, m028, m029, m030, m031, m032, m033, m034, m035, m036, m037, m038, m038, m039, m039, m040, m040, m041, m041, m042, m042, m043, m043, m044, m044, m045, m046, m046, m047, m047, m048, m048, m049, m049, m050, m050, m051, m051, m052, m052, m053, m053, m054, m054, m055, m055,
    ]) {
      await db.exec(sql)
    }

    expect((await db.query(`select
      has_column_privilege('authenticated','public.users','email','UPDATE') as email,
      has_column_privilege('authenticated','public.users','photo','UPDATE') as photo,
      has_column_privilege('authenticated','public.users','contact','UPDATE') as contact`)).rows)
      .toEqual([{ email: false, photo: true, contact: true }])

    const checks = (await db.query<{ check_name: string; present: boolean }>(inventory)).rows
    expect(checks).toHaveLength(13)
    expect(checks.every((c) => c.present)).toBe(true)

    const uidAdmin1 = '00000000-0000-0000-0000-000000000001'
    const uidAdmin2 = '00000000-0000-0000-0000-000000000002'
    const uidStudent = '00000000-0000-0000-0000-000000000003'
    const uidLate = '00000000-0000-0000-0000-000000000004'
    const uidOtherOff = '00000000-0000-0000-0000-000000000005'
    const uidDisposable = '00000000-0000-0000-0000-000000000006'
    const uidSanctioned = '00000000-0000-0000-0000-000000000007'

    await db.exec(`
      insert into public.organizations (id, name, slug, is_active) values (2, 'Club B', 'club-b', true);
      insert into public.users (id, student_id, first_name, last_name, section, year_level, gender, org_id, auth_user_id, is_active, is_verified, is_admin, is_super_admin) values
        (1, 'ADMIN001', 'OrgA', 'Admin', 'N/A', 'N/A', 'N/A', 1, '${uidAdmin1}', 1, 1, 1, true),
        (2, 'ADMIN002', 'OrgB', 'Admin', 'N/A', 'N/A', 'N/A', 2, '${uidAdmin2}', 1, 1, 1, false),
        (3, '2026001', 'Stu', 'One', 'BSIT 2A', '2nd', 'F', 1, '${uidStudent}', 1, 1, 0, false),
        (4, '2026002', 'Stu', 'Late', 'BSIT 2A', '2nd', 'M', 1, '${uidLate}', 1, 1, 0, false),
        (5, '2026003', 'OrgB', 'Officer', 'BSIT 2A', '2nd', 'M', 2, '${uidOtherOff}', 1, 1, 0, false),
        (6, '2026004', 'Disp', 'Member', 'BSIT 2A', '2nd', 'F', 1, '${uidDisposable}', 1, 1, 0, false),
        (7, '2026005', 'Sanc', 'Member', 'BSIT 2A', '2nd', 'F', 1, '${uidSanctioned}', 1, 1, 0, false);
      insert into public.memberships (user_id, org_id, is_admin, status) values
        (3, 2, false, 'active'),
        (5, 1, false, 'active')
      on conflict do nothing;
      insert into public.events (event_id, event_name, event_date, has_am_session, has_pm_session, status, org_id) values
        ('EVT-FULL', 'Full Day', '2026-08-20', 1, 1, 'completed', 1),
        ('EVT-CLEAN', 'No Finance', '2026-08-21', 1, 0, 'upcoming', 1);
      insert into public.attendance (record_id, student_id, student_name, section, event_id, session_type, scan_time, attendance_date, scanned_by, status, org_id) values
        ('ATT-1', '2026001', 'Stu One', 'BSIT 2A', 'EVT-FULL', 'am_in', '2026-08-20T08:00:00+08:00', '2026-08-20', 1, 'Present', 1),
        ('ATT-2', '2026001', 'Stu One', 'BSIT 2A', 'EVT-FULL', 'am_out', '2026-08-20T12:00:00+08:00', '2026-08-20', 1, 'Present', 1),
        ('ATT-3', '2026002', 'Stu Late', 'BSIT 2A', 'EVT-FULL', 'am_in', '2026-08-20T08:30:00+08:00', '2026-08-20', 1, 'Late', 1),
        ('ATT-4', '2026002', 'Stu Late', 'BSIT 2A', 'EVT-FULL', 'am_out', '2026-08-20T12:00:00+08:00', '2026-08-20', 1, 'Present', 1),
        ('ATT-5', '2026002', 'Stu Late', 'BSIT 2A', 'EVT-FULL', 'pm_in', '2026-08-20T13:30:00+08:00', '2026-08-20', 1, 'Late', 1),
        ('ATT-6', '2026002', 'Stu Late', 'BSIT 2A', 'EVT-FULL', 'pm_out', '2026-08-20T17:00:00+08:00', '2026-08-20', 1, 'Present', 1),
        ('ATT-7', '2026003', 'OrgB Officer', 'BSIT 2A', 'EVT-FULL', 'am_in', '2026-08-20T08:30:00+08:00', '2026-08-20', 1, 'Late', 1),
        ('ATT-8', '2026003', 'OrgB Officer', 'BSIT 2A', 'EVT-FULL', 'am_out', '2026-08-20T12:00:00+08:00', '2026-08-20', 1, 'Present', 1);
      select public.update_attendance_summary('2026001', 'EVT-FULL');
      select public.update_attendance_summary('2026002', 'EVT-FULL');
      select public.update_attendance_summary('2026003', 'EVT-FULL');
    `)

    await db.exec(`set role authenticated; set test.uid = '${uidStudent}';`)
    expect((await db.query('select public.switch_org(2) result')).rows).toEqual([{ result: { switched: true, org_id: 2 } }])
    await db.exec('select public.switch_org(1); reset role; update public.organizations set is_active=false where id=2; set role authenticated')
    await expect(db.exec('select public.switch_org(2)')).rejects.toThrow(/unavailable/)
    await db.exec('reset role; update public.organizations set is_active=true where id=2; update public.users set is_active=0 where id=3; set role authenticated')
    await expect(db.exec('select public.switch_org(2)')).rejects.toThrow(/Active account/)
    await db.exec('reset role; update public.users set is_active=1 where id=3')
    await db.exec(`set role authenticated; set test.uid = '${uidAdmin1}';`)
    await expect(db.exec('select public.switch_org(2)')).rejects.toThrow(/unavailable/)
    const page = await db.query<{report: {expected: number}}>("select public.attendance_report_page(1,1,'attendance','EVT-FULL',0,null) as report")
    expect(page.rows[0].report.expected).toBe(8)
    const totals = await db.query("select public.attendance_report_page(1,1,'summary','EVT-FULL',0,null)->>'expected' as students, public.attendance_report_page(1,1,'analytics',null,0,null)->>'expected' as events")
    expect(totals.rows).toEqual([{students: '3', events: '2'}])
    await db.exec("select public.record_attendance_export(1,1,'attendance','EVT-FULL','csv','test.csv',8,100)")
    expect((await db.query('select report_kind, content from report_exports')).rows).toEqual([{ report_kind: 'event', content: null }])
    await expect(db.exec("select public.attendance_report_page(2,1,'analytics',null,0,null)")).rejects.toThrow(/access required/)
    await db.exec(`set test.uid = '${uidStudent}';`)
    await expect(db.exec("select public.attendance_report_page(1,3,'summary','EVT-FULL',0,null)")).rejects.toThrow(/access required/)
    expect((await db.query('select * from report_exports')).rows).toHaveLength(0)
    await db.exec('reset role')

    await db.exec(`
      insert into public.officer_roles(user_id,org_id,role) values(3,1,'Year Representative');
      set role authenticated;
    `)
    await expect(db.exec("select public.attendance_report_page(1,3,'analytics',null,0,null)")).rejects.toThrow(/access required/)
    await db.exec("reset role; update public.officer_roles set role='Secretary' where user_id=3; set role authenticated")
    expect((await db.query('select id from report_exports')).rows).toHaveLength(1)
    await db.exec("reset role; delete from public.officer_roles where user_id=3")

    // P1-1: Full-day summary classifications.
    const summaries = (
      await db.query<{ student_id: string; overall_status: string }>(
        `select student_id, overall_status from public.attendance_summary where event_id = 'EVT-FULL' order by student_id`,
      )
    ).rows
    expect(summaries).toEqual([
      { student_id: '2026001', overall_status: 'Incomplete' },
      { student_id: '2026002', overall_status: 'Late' },
      { student_id: '2026003', overall_status: 'Incomplete' },
    ])

    // P1-2: Same user can hold active Secretary role in Org 1 and Org 2 simultaneously.
    await db.exec(`set role authenticated; set test.uid = '${uidAdmin1}';`)
    await db.query(`select public.assign_officer('2026001', 'Secretary')`)
    await db.exec(`set test.uid = '${uidAdmin2}';`)
    await db.query(`select public.assign_officer('2026001', 'Secretary')`)
    await db.query(`select public.assign_officer('2026003', 'Secretary')`)
    await db.exec(`reset role;`)
    const roleRows = (
      await db.query<{ org_id: number; role: string }>(
        `select org_id, role from public.officer_roles where user_id = 3 and is_active = 1 order by org_id`,
      )
    ).rows
    expect(roleRows).toEqual([
      { org_id: 1, role: 'Secretary' },
      { org_id: 2, role: 'Secretary' },
    ])

    await verifyStations(db,uidAdmin1,uidStudent,uidLate)
    await verifyGeneration(db,uidAdmin1,uidStudent)

    // P1-3: Sanctions use active memberships, exclude Org 1 officers only, and exempt Late.
    await db.exec(`set role authenticated; set test.uid = '${uidAdmin1}';`)
    const generated = (
      await db.query<{ count: number }>(`select (public.sanction_generation(1,1,'EVT-FULL',public.sanction_generation(1,1,'EVT-FULL')->>'token')->>'generated')::int as count`)
    ).rows[0].count
    expect(generated).toBe(3) // 2026003 (Org 2 officer), 2026004, 2026005 — NOT 2026001 (Org 1 officer) or 2026002 (Late)
    await db.exec(`reset role;`)
    const sanctioned = (
      await db.query<{ student_id: string }>(
        `select student_id from public.sanctions where event_id = 'EVT-FULL' order by student_id`,
      )
    ).rows.map((r) => r.student_id)
    expect(sanctioned).toEqual(['2026003', '2026004', '2026005'])

    await verifyReviews(db,uidAdmin1,uidSanctioned,uidLate,uidStudent)

    await verifyPayments(db,uidLate,uidSanctioned,uidDisposable)

    // P1-4: Cross-actor request_id collision in finance_journal raises cleanly.
    const reqUuid = '99999999-9999-4999-8999-999999999999'
    await db.exec(`grant usage on schema public to service_role; grant select on all tables in schema public to service_role; set role service_role;`)
    const snap = (
      await db.query<{ book: { revision: string } }>(
        `select public.finance_journal('${uidAdmin1}', 1, '${reqUuid}', '', null) as book`,
      )
    ).rows[0].book
    await db.query(`select public.finance_journal($1, 1, $2, $3, $4::jsonb)`, [
      uidAdmin1,
      reqUuid,
      snap.revision,
      JSON.stringify([{ action: 'publish', id: `${reqUuid}:1`, actor: 'ADMIN001', parts: [] }]),
    ])
    await expect(
      db.query(`select public.finance_journal($1, 1, $2, $3, $4::jsonb)`, [
        uidStudent,
        reqUuid,
        snap.revision,
        JSON.stringify([{ action: 'publish', id: `${reqUuid}:1`, actor: '2026001', parts: [] }]),
      ]),
    ).rejects.toThrow(/Duplicate request ID/i)

    // P1-5: Hard-delete RPCs preserve events/members with financial or sanction history.
    await db.exec(`reset role; set role authenticated; set test.uid = '${uidAdmin1}';`)
    await expect(db.query(`select public.delete_event('EVT-FULL')`)).rejects.toThrow(
      /financial or sanction history/i,
    )
    await expect(db.query(`select public.delete_user_local(7)`)).rejects.toThrow(
      /financial or sanction history/i,
    )
    const bulkDeleted = (
      await db.query<{ n: number }>(`select public.delete_all_members() as n`)
    ).rows[0].n
    expect(bulkDeleted).toBe(1) // Only user 6 (disposable) is removed.
    expect((await db.query(`select public.delete_event('EVT-CLEAN')`)).rows).toHaveLength(1)
    await verifyOrganizations(db,uidAdmin1,uidAdmin2)
    await verifyImports(db,uidAdmin1,uidStudent)
    await verifyOnboarding(db)

    // Migration 051: Announcements permissions & org-scoped event validation.
    await db.exec(`reset role; delete from public.officer_roles where user_id = 3 and org_id = 1; insert into public.officer_roles(user_id, org_id, role) values (3, 1, 'Year Representative'); set role authenticated; set test.uid = '${uidStudent}';`)
    expect((await db.query<{ ok: boolean }>(`select public.can_post_announcements() as ok`)).rows[0].ok).toBe(false)
    await expect(db.query(`select public.create_announcement('EVT-FULL', 'Blocked', 'Rep cannot post', 'normal')`)).rejects.toThrow(/Officer access required/i)

    await db.exec(`reset role; update public.officer_roles set role = 'Secretary' where user_id = 3 and org_id = 1; set role authenticated; set test.uid = '${uidStudent}';`)
    expect((await db.query<{ ok: boolean }>(`select public.can_post_announcements() as ok`)).rows[0].ok).toBe(true)
    await expect(db.query(`select public.create_announcement('EVT-FULL', '   ', 'Blank title', 'normal')`)).rejects.toThrow(/Title is required/i)
    await expect(db.query(`select public.create_announcement('EVT-FULL', 'Bad priority', 'Msg', 'critical')`)).rejects.toThrow(/Invalid announcement priority/i)
    await expect(db.query(`select public.create_announcement('EVT-MISSING', 'Missing event', 'Msg', 'normal')`)).rejects.toThrow(/Event not found/i)
    const created = (await db.query<{ title: string; priority: string }>(`select title, priority from public.create_announcement('EVT-FULL', '  Room update  ', '  Move to 401  ', 'high')`)).rows[0]
    expect(created).toEqual({ title: 'Room update', priority: 'high' })
    await db.exec(`reset role; delete from public.officer_roles where user_id = 3 and org_id = 1;`)

    // Migration 052: Analytics workspace isolation & permissions.
    await db.exec(`
      insert into public.events (event_id, event_name, event_date, has_am_session, has_pm_session, status, org_id)
      values ('EVT-ORG2', 'Club B Meeting', '2026-08-22', 1, 0, 'upcoming', 2)
      on conflict (event_id) do nothing;
      insert into public.attendance_summary (student_id, event_id, overall_status, org_id)
      values ('2026001', 'EVT-ORG2', 'Present', 2)
      on conflict do nothing;
    `)

    // Regular student gets org-scoped personal summary only, with empty org-wide arrays.
    await db.exec(`set role authenticated; set test.uid = '${uidStudent}';`)
    const studentAn = (await db.query<{ data: { is_officer: boolean; events: unknown[]; sections: unknown[]; daily: unknown[]; sessions: unknown[]; personal: { total: number; present: number } } }>(`select public.analytics_data() as data`)).rows[0].data
    expect(studentAn.is_officer).toBe(false)
    expect(studentAn.events).toEqual([])
    expect(studentAn.sections).toEqual([])
    expect(studentAn.daily).toEqual([])
    expect(studentAn.sessions).toEqual([])
    // 2026001 is Incomplete in org 1 (EVT-FULL) and Present in org 2 (EVT-ORG2):
    // personal summary must strictly reflect org 1 only (no cross-org leak).
    expect(studentAn.personal).toEqual({ total: 1, present: 0 })

    // Year Representative and Class Representative are both blocked.
    await db.exec(`reset role; insert into public.officer_roles(user_id, org_id, role) values (3, 1, 'Year Representative'); set role authenticated; set test.uid = '${uidStudent}';`)
    await expect(db.query(`select public.analytics_data()`)).rejects.toThrow(/Representatives only have scanner access/i)
    await db.exec(`reset role; update public.officer_roles set role = 'Class Representative' where user_id = 3 and org_id = 1; set role authenticated; set test.uid = '${uidStudent}';`)
    await expect(db.query(`select public.analytics_data()`)).rejects.toThrow(/Representatives only have scanner access/i)

    // DIGITS officer & super-admin both see ONLY their active org (never EVT-ORG2).
    await db.exec(`reset role; update public.officer_roles set role = 'Secretary' where user_id = 3 and org_id = 1; set role authenticated; set test.uid = '${uidStudent}';`)
    const officerAn = (await db.query<{ data: { is_officer: boolean; events: { event_id: string }[]; personal: unknown } }>(`select public.analytics_data() as data`)).rows[0].data
    expect(officerAn.is_officer).toBe(true)
    expect(officerAn.personal).toBeNull()
    expect(officerAn.events.some((e) => e.event_id === 'EVT-FULL')).toBe(true)
    expect(officerAn.events.some((e) => e.event_id === 'EVT-ORG2')).toBe(false)

    await db.exec(`reset role; set role authenticated; set test.uid = '${uidAdmin1}';`)
    const superAn = (await db.query<{ data: { is_officer: boolean; events: { event_id: string }[] } }>(`select public.analytics_data() as data`)).rows[0].data
    expect(superAn.is_officer).toBe(true)
    expect(superAn.events.some((e) => e.event_id === 'EVT-ORG2')).toBe(false)
    await db.exec(`reset role; delete from public.officer_roles where user_id = 3 and org_id = 1;`)

    // Migration 054: Security and access-control hardening (SEC-1 through SEC-10).
    expect((await db.query<{ priv: boolean }>(`select has_schema_privilege('authenticated', 'atenza_private', 'USAGE') as priv`)).rows[0].priv).toBe(false)

    // SEC-2, SEC-5, SEC-6, SEC-7: Deputy PIO cannot deactivate/delete/update super-admin,
    // cannot deactivate multi-org members globally, cannot self-escalate or assign invalid roles,
    // cannot bypass sanction_page via direct SELECT, and cannot read null-org audit logs.
    const uidSecOfficer = '00000000-0000-4000-8000-000000000054'
    await db.exec(`
      reset role;
      grant select on public.users, public.events, public.announcements, public.organizations,
        public.attendance, public.attendance_summary, public.sanctions, public.audit_logs,
        public.duplicate_scan_reviews to authenticated;
      insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data)
      values ('${uidSecOfficer}', 'sec054@example.org', now(), '{"provider":"email"}');
      insert into public.users(student_id, first_name, last_name, section, year_level, gender, email, org_id, auth_user_id, is_active, is_verified, is_admin, is_super_admin)
      values ('2026099', 'Sec', 'Officer', 'AI11', '1st Year', 'Female', 'sec054@example.org', 1, '${uidSecOfficer}', 1, 1, 0, false);
      insert into public.officer_roles(user_id, org_id, role, is_active)
      select id, 1, 'Deputy PIO', 1 from public.users where student_id = '2026099';
      insert into public.audit_logs(user_id, action, details, org_id) values (1, 'global_audit', 'super-only', null);
      set role authenticated; set test.uid = '${uidSecOfficer}';
    `)
    const secId = (await db.query<{ id: number }>(`select public.current_profile_id() as id`)).rows[0].id
    await expect(db.query(`select public.set_user_active(1, false)`)).rejects.toThrow(/platform administrator/i)
    await expect(db.query(`select public.delete_user_local(1)`)).rejects.toThrow(/platform administrator/i)
    await expect(db.query(`select public.set_user_active(3, false)`)).rejects.toThrow(/another organization/i)
    await expect(db.query(`select public.assign_officer('2026099', 'Treasurer')`)).rejects.toThrow(/own officer role/i)
    await expect(db.query(`select public.assign_officer('2026001', 'FakeRole')`)).rejects.toThrow(/Invalid officer role/i)
    expect((await db.query(`update public.users set contact = 'hacked' where id = 1 returning id`)).rows).toHaveLength(0)
    expect((await db.query(`select id from public.sanctions where user_id <> ${secId}`)).rows).toHaveLength(0)
    expect((await db.query(`select id from public.audit_logs where org_id is null`)).rows).toHaveLength(0)

    // SEC-1: Removing a member deactivates their officer_roles and revokes org context & admin privileges.
    await db.exec(`reset role; set role authenticated; set test.uid = '${uidAdmin1}';`)
    await db.query(`select public.organization_admin(1, 'remove', jsonb_build_object('user', ${secId}, 'expected', false, 'reason', 'Audit removal'))`)
    await db.exec(`reset role; set role authenticated; set test.uid = '${uidSecOfficer}';`)
    expect((await db.query<{ org: number | null; admin: boolean; officer: boolean }>(`
      select public.current_org_id() as org, public.current_is_admin() as admin, public.current_is_officer() as officer
    `)).rows[0]).toEqual({ org: null, admin: false, officer: false })
    expect((await db.query(`select event_id from public.events`)).rows).toHaveLength(0)
    expect((await db.query(`select id from public.announcements`)).rows).toHaveLength(0)
    expect((await db.query(`select id from public.organizations`)).rows).toHaveLength(0)
    await expect(db.query(`select public.set_user_active(5, false)`)).rejects.toThrow(/Admin only/i)

    // Restore user to Org 1 and verify old Deputy PIO role was deactivated (not resurrected on re-add).
    await db.exec(`reset role; set role authenticated; set test.uid = '${uidAdmin1}';`)
    await db.query(`select public.organization_admin(1, 'add', jsonb_build_object('student', '2026099', 'admin', false))`)
    await db.exec(`reset role; set role authenticated; set test.uid = '${uidSecOfficer}';`)
    expect((await db.query<{ admin: boolean }>(`select public.current_is_admin() as admin`)).rows[0].admin).toBe(false)

    // SEC-4: Class Representative sees only own attendance / own scanned_by rows,
    // only own attendance_summary, and cannot read or resolve duplicate_scan_reviews.
    await db.exec(`
      reset role;
      insert into public.officer_roles(user_id, org_id, role, is_active) values (${secId}, 1, 'Class Representative', 1)
      on conflict (user_id, org_id, role) do update set is_active = 1;
      insert into public.duplicate_scan_reviews(client_scan_id, student_id, student_name, section, event_id, event_name, session_type, scan_time, attendance_date, org_id)
      values ('sec4-dup', '2026001', 'Stu One', 'BSIT 2A', 'EVT-FULL', 'Full Day', 'am_in', '2026-08-20T08:05:00+08:00', '2026-08-20', 1);
      set role authenticated; set test.uid = '${uidSecOfficer}';
    `)
    expect((await db.query(`select id from public.attendance where student_id <> '2026099' and scanned_by <> ${secId}`)).rows).toHaveLength(0)
    expect((await db.query(`select id from public.attendance_summary where student_id <> '2026099'`)).rows).toHaveLength(0)
    expect((await db.query(`select review_id from public.duplicate_scan_reviews`)).rows).toHaveLength(0)
    await expect(db.query(`select public.list_duplicate_reviews(10)`)).rejects.toThrow(/Officer or admin only/i)
    await expect(db.query(`select public.resolve_duplicate_reviews(array[1]::bigint[], 'dismissed')`)).rejects.toThrow(/Officer or admin only/i)

    // SEC-3 & SEC-8: Inactive organization blocks admin mutations; inactive membership hidden from list_organizations().
    await db.exec(`
      reset role;
      update public.memberships set status = 'inactive' where user_id = 5 and org_id = 1;
      set role authenticated; set test.uid = '${uidOtherOff}';
    `)
    const listOrgs = (await db.query<{ orgs: { id: number }[] }>(`select public.list_organizations() as orgs`)).rows[0].orgs
    expect(listOrgs.some((o) => o.id === 1)).toBe(false)

    await db.exec(`reset role; update public.organizations set is_active = false where id = 2; set role authenticated; set test.uid = '${uidAdmin2}';`)
    await expect(db.query(`select public.create_event('Blocked', 'd', '2026-08-22', 'Room', true, '08:00', '08:15', '11:00', '11:30', false, null, null, null, null, 'upcoming')`)).rejects.toThrow(/Not authorized/i)
    await expect(db.query(`select public.set_user_active(5, false)`)).rejects.toThrow(/Admin only/i)
    await expect(db.query(`select public.delete_all_roles()`)).rejects.toThrow(/Admin only/i)
    await db.exec(`reset role; update public.organizations set is_active = true where id = 2;`)
    await db.exec(`reset role; delete from public.officer_roles where user_id = 3 and org_id = 1;`)

    // Migration 055: atenza_finance.eligible excludes suspended memberships and inactive users
    // when issuing new assessments, while leaving existing materialized assessments intact.
    await db.exec(`
      reset role;
      delete from public.officer_roles where user_id = ${secId} and org_id = 1;
      insert into public.officer_roles(user_id, org_id, role, is_active) values (${secId}, 1, 'Treasurer', 1)
      on conflict (user_id, org_id, role) do update set is_active = 1;
      insert into atenza_finance.periods(org_id, year_start, term, starts, ends, created_by)
      values (1, 2026, 'first', '2026-08-01', '2026-12-20', 1)
      on conflict (org_id, year_start, term) do nothing;
      insert into atenza_finance.enrollments(org_id, period_id, student, enrolled, last_day)
      select 1, id, 3, '2026-08-01', '2026-12-20' from atenza_finance.periods where org_id = 1 and year_start = 2026 and term = 'first'
      on conflict do nothing;
      insert into atenza_finance.enrollments(org_id, period_id, student, enrolled, last_day)
      select 1, id, 7, '2026-08-01', '2026-12-20' from atenza_finance.periods where org_id = 1 and year_start = 2026 and term = 'first'
      on conflict do nothing;
      update public.memberships set status = 'suspended' where org_id = 1 and user_id = 7;
    `)
    const period055 = (
      await db.query<{ id: string }>(
        `select id from atenza_finance.periods where org_id = 1 and year_start = 2026 and term = 'first'`,
      )
    ).rows[0].id
    await db.exec(`set role authenticated; set test.uid = '${uidSecOfficer}';`)
    const opened055 = (
      await db.query<{ res: { issued: number } }>(
        `select public.finance_assessments(1, 'open', $1::jsonb) as res`,
        [JSON.stringify({ period: period055 })],
      )
    ).rows[0].res
    expect(opened055.issued).toBe(1) // Only active enrolled user 3; suspended user 7 excluded.
    await db.exec(`reset role; update public.memberships set status = 'active' where org_id = 1 and user_id = 7; update public.users set is_active = 0 where id = 7;`)
    const memCamp055 = (
      await db.query<{ id: string }>(
        `select id from atenza_finance.campaigns where org_id = 1 and period_id = $1 and kind = 'membership'`,
        [period055],
      )
    ).rows[0].id
    await db.exec(`set role authenticated; set test.uid = '${uidSecOfficer}';`)
    const synced055 = (
      await db.query<{ res: { issued: number } }>(
        `select public.finance_assessments(1, 'sync', $1::jsonb) as res`,
        [JSON.stringify({ period: period055, campaign: memCamp055 })],
      )
    ).rows[0].res
    expect(synced055.issued).toBe(0) // Deactivated user 7 still excluded.
    await db.exec(`reset role; update public.users set is_active = 1 where id = 7;`)
    await db.exec(`set role authenticated; set test.uid = '${uidSecOfficer}';`)
    const syncedActive055 = (
      await db.query<{ res: { issued: number } }>(
        `select public.finance_assessments(1, 'sync', $1::jsonb) as res`,
        [JSON.stringify({ period: period055, campaign: memCamp055 })],
      )
    ).rows[0].res
    expect(syncedActive055.issued).toBe(1) // Reactivated user 7 is now assessed on sync.
    await db.exec(`reset role; delete from public.officer_roles where user_id = ${secId} and org_id = 1;`)
    await db.exec(`reset role; delete from public.officer_roles where user_id = 3 and org_id = 1;`)
  } finally {
    await db.close()
  }
}, 30_000)
