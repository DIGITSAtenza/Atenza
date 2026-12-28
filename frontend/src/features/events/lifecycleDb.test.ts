import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
import rpcs016b from '../../../supabase/migrations/016b_org_scope_rpcs.sql?raw'
import gate018 from '../../../supabase/migrations/018_event_gate_admin_tier.sql?raw'
import scan021 from '../../../supabase/migrations/021_scan_reconciliation.sql?raw'
import codes025 from '../../../supabase/migrations/025_scan_codes.sql?raw'
import verify029 from '../../../supabase/migrations/029_station_verification.sql?raw'
import cases030 from '../../../supabase/migrations/030_attendance_cases.sql?raw'
import creation035 from '../../../supabase/migrations/035_event_creation.sql?raw'
import lifecycle036 from '../../../supabase/migrations/036_event_lifecycle.sql?raw'
import inventory from '../../../supabase/checks/attendance_release_inventory.sql?raw'

const USERS = {
  superAdmin: '11111111-1111-4111-8111-111111111101',
  orgAdmin: '11111111-1111-4111-8111-111111111102',
  president: '11111111-1111-4111-8111-111111111103',
  vp: '11111111-1111-4111-8111-111111111104',
  pio: '11111111-1111-4111-8111-111111111105',
  deputyPio: '11111111-1111-4111-8111-111111111106',
  secretary: '11111111-1111-4111-8111-111111111107',
  treasurer: '11111111-1111-4111-8111-111111111108',
  classRep: '11111111-1111-4111-8111-111111111109',
  student: '11111111-1111-4111-8111-111111111110',
  suspendedPres: '11111111-1111-4111-8111-111111111111',
  inactiveAdmin: '11111111-1111-4111-8111-111111111112',
  org2Admin: '11111111-1111-4111-8111-111111111113',
  org1PresInOrg2: '11111111-1111-4111-8111-111111111114',
} as const

function extractFunction(sql: string, signaturePrefix: string): string {
  const start = sql.indexOf(signaturePrefix)
  if (start === -1) {
    throw new Error(`Missing function ${signaturePrefix}`)
  }
  const endMarker = 'END; $function$;'
  const end = sql.indexOf(endMarker, start)
  if (end === -1) {
    throw new Error(`Missing terminator for ${signaturePrefix}`)
  }
  return sql.slice(start, end + endMarker.length)
}

interface AuditDetail {
  event_id: string
  actor: number
  org_id: number
  old_status: string
  new_status: string
  reason: string | null
  timestamp: string
}

interface EventRow {
  event_id: string
  org_id: number
  status: string | null
  completed_at: Date | string | null
  verify_identity: boolean
}

async function createTestDb() {
  const db = new PGlite()
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;

    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid', true), '')::uuid
    $$;
    grant execute on function auth.uid() to anon, authenticated, service_role;

    create table public.organizations (
      id integer primary key,
      name text not null,
      slug text not null unique,
      is_active boolean not null default true
    );
    insert into public.organizations values (1, 'DIGITS', 'digits', true), (2, 'Other Org', 'other', true);

    create table public.users (
      id integer primary key,
      student_id text unique not null,
      last_name text not null,
      first_name text not null,
      section text not null,
      year_level text not null,
      gender text not null,
      is_active integer not null default 1,
      is_admin integer not null default 0,
      is_super_admin boolean not null default false,
      auth_user_id text unique,
      org_id integer not null references public.organizations(id)
    );

    create table public.memberships (
      id serial primary key,
      user_id integer not null references public.users(id),
      org_id integer not null references public.organizations(id),
      is_admin boolean not null default false,
      status text not null default 'active',
      unique (user_id, org_id)
    );

    create table public.officer_roles (
      id serial primary key,
      user_id integer not null references public.users(id),
      role text not null,
      is_active integer not null default 1,
      org_id integer not null references public.organizations(id),
      unique (user_id, role)
    );

    create table public.events (
      id serial primary key,
      event_id text unique not null,
      event_name text not null,
      description text,
      event_date text not null,
      venue text,
      has_am_session integer default 1,
      am_timein_start text,
      am_timein_cutoff text,
      am_timeout_start text,
      am_timeout_cutoff text,
      has_pm_session integer default 0,
      pm_timein_start text,
      pm_timein_cutoff text,
      pm_timeout_start text,
      pm_timeout_cutoff text,
      created_by integer references public.users(id),
      status text default 'upcoming',
      created_at text default now()::text,
      org_id integer not null references public.organizations(id)
    );

    create table public.attendance (
      id serial primary key,
      record_id text unique not null,
      student_id text not null references public.users(student_id),
      student_name text not null,
      section text not null,
      event_id text not null references public.events(event_id),
      session_type text not null,
      scan_time text not null,
      attendance_date date not null,
      scanned_by integer not null references public.users(id),
      status text default 'Present',
      is_verified integer default 0,
      created_at text default now()::text,
      org_id integer not null references public.organizations(id),
      unique (student_id, event_id, session_type, attendance_date)
    );

    create table public.attendance_summary (
      id serial primary key,
      student_id text not null references public.users(student_id),
      event_id text not null references public.events(event_id),
      am_status text,
      pm_status text,
      overall_status text,
      am_time_in text,
      am_time_out text,
      pm_time_in text,
      pm_time_out text,
      updated_at text default now()::text,
      org_id integer not null references public.organizations(id),
      unique (student_id, event_id)
    );

    create table public.announcements (
      id serial primary key,
      announcement_id text unique not null,
      event_id text not null references public.events(event_id),
      org_id integer not null references public.organizations(id)
    );

    create table public.report_exports (
      id serial primary key,
      event_id text references public.events(event_id)
    );

    create table public.notifications (
      id serial primary key,
      user_id integer not null references public.users(id),
      type text not null,
      title text not null,
      message text,
      link text,
      org_id integer not null references public.organizations(id)
    );

    create table public.audit_logs (
      id serial primary key,
      user_id integer references public.users(id),
      action text not null,
      details text,
      org_id integer references public.organizations(id),
      created_at text default now()::text
    );

    create table public.sanctions (
      id serial primary key,
      org_id integer not null references public.organizations(id),
      event_id text not null references public.events(event_id),
      student_id text not null references public.users(student_id)
    );

    create table public.attendance_sync_attempts (
      attempt_id serial primary key,
      client_scan_id text unique not null,
      student_id text not null,
      student_name text not null,
      section text not null,
      event_id text not null,
      event_name text not null,
      session_type text not null,
      scan_time text not null,
      attendance_date text not null,
      scanned_by integer not null,
      org_id integer not null,
      status text not null,
      message text,
      created_at timestamptz not null default now()
    );

    create table public.duplicate_scan_reviews (
      review_id serial primary key,
      client_scan_id text,
      student_id text not null,
      student_name text not null,
      section text not null,
      event_id text not null,
      event_name text not null,
      session_type text not null,
      scan_time text not null,
      attendance_date text not null,
      org_id integer not null,
      created_at timestamptz not null default now()
    );

    create function public.current_profile_id() returns int
      language sql stable security definer set search_path = public as $$
        select id from public.users where auth_user_id = auth.uid()::text and is_active = 1 limit 1;
      $$;
    create function public.current_student_id() returns text
      language sql stable security definer set search_path = public as $$
        select student_id from public.users where auth_user_id = auth.uid()::text and is_active = 1 limit 1;
      $$;
    create function public.current_org_id() returns int
      language sql stable security definer set search_path = public as $$
        select org_id from public.users where auth_user_id = auth.uid()::text and is_active = 1 limit 1;
      $$;
    create function public.current_is_super_admin() returns boolean
      language sql stable security definer set search_path = public as $$
        select coalesce((select is_super_admin from public.users where auth_user_id = auth.uid()::text limit 1), false);
      $$;
    create function public.is_member_of_org(p_user_id int, p_org_id int) returns boolean
      language sql stable security definer set search_path = public as $$
        select exists(
          select 1 from public.memberships where user_id = p_user_id and org_id = p_org_id and status = 'active'
        );
      $$;
    create function public.current_is_admin() returns boolean
      language sql stable security definer set search_path = public as $$
        select public.current_is_super_admin() or coalesce(
          (select m.is_admin
             from public.users u
             join public.memberships m on m.user_id = u.id and m.org_id = u.org_id
            where u.auth_user_id = auth.uid()::text and u.is_active = 1 and m.status = 'active'
            limit 1),
          false
        ) or exists (
          select 1 from public.officer_roles r join public.users u on u.id = r.user_id
           where u.auth_user_id = auth.uid()::text and u.is_active = 1 and r.is_active = 1
             and r.org_id = u.org_id and r.role in ('President', 'Vice President', 'PIO', 'Deputy PIO')
        );
      $$;
    create function public.current_is_officer() returns boolean
      language sql stable security definer set search_path = public as $$
        select exists (
          select 1 from public.officer_roles r join public.users u on u.id = r.user_id
           where u.auth_user_id = auth.uid()::text and u.is_active = 1 and r.is_active = 1 and r.org_id = u.org_id
        );
      $$;

    insert into public.users (id, student_id, last_name, first_name, section, year_level, gender, is_active, is_admin, is_super_admin, auth_user_id, org_id) values
      (1,  'ADMIN001', 'Super',     'Admin',   'AI41', '4th Year', 'N/A', 1, 1, true,  '${USERS.superAdmin}',     1),
      (2,  '2023002',  'Org',       'Admin',   'AI41', '4th Year', 'N/A', 1, 1, false, '${USERS.orgAdmin}',       1),
      (3,  '2023003',  'Pres',      'Officer', 'AI31', '3rd Year', 'N/A', 1, 0, false, '${USERS.president}',      1),
      (4,  '2023004',  'VP',        'Officer', 'AI31', '3rd Year', 'N/A', 1, 0, false, '${USERS.vp}',             1),
      (5,  '2023005',  'PIO',       'Officer', 'AI31', '3rd Year', 'N/A', 1, 0, false, '${USERS.pio}',            1),
      (6,  '2023006',  'Deputy',    'PIO',     'AI31', '3rd Year', 'N/A', 1, 0, false, '${USERS.deputyPio}',      1),
      (7,  '2023007',  'Sec',       'Officer', 'AI21', '2nd Year', 'N/A', 1, 0, false, '${USERS.secretary}',      1),
      (8,  '2023008',  'Treas',     'Officer', 'AI21', '2nd Year', 'N/A', 1, 0, false, '${USERS.treasurer}',      1),
      (9,  '2023009',  'Rep',       'Class',   'AI11', '1st Year', 'N/A', 1, 0, false, '${USERS.classRep}',       1),
      (10, '2023010',  'Plain',     'Student', 'AI11', '1st Year', 'N/A', 1, 0, false, '${USERS.student}',        1),
      (11, '2023011',  'Suspended', 'Pres',    'AI31', '3rd Year', 'N/A', 1, 0, false, '${USERS.suspendedPres}',  1),
      (12, '2023012',  'Inactive',  'Admin',   'AI41', '4th Year', 'N/A', 0, 1, false, '${USERS.inactiveAdmin}',  1),
      (13, '2023013',  'Other',     'Admin',   'BI11', '1st Year', 'N/A', 1, 1, false, '${USERS.org2Admin}',      2),
      (14, '2023014',  'Switched',  'Officer', 'AI31', '3rd Year', 'N/A', 1, 0, false, '${USERS.org1PresInOrg2}', 2);

    insert into public.memberships (user_id, org_id, is_admin, status) values
      (1,  1, true,  'active'),
      (2,  1, true,  'active'),
      (3,  1, false, 'active'),
      (4,  1, false, 'active'),
      (5,  1, false, 'active'),
      (6,  1, false, 'active'),
      (7,  1, false, 'active'),
      (8,  1, false, 'active'),
      (9,  1, false, 'active'),
      (10, 1, false, 'active'),
      (11, 1, false, 'suspended'),
      (12, 1, true,  'active'),
      (13, 2, true,  'active'),
      (14, 1, false, 'active'),
      (14, 2, false, 'active');

    insert into public.officer_roles (user_id, role, is_active, org_id) values
      (3,  'President',            1, 1),
      (4,  'Vice President',       1, 1),
      (5,  'PIO',                  1, 1),
      (6,  'Deputy PIO',           1, 1),
      (7,  'Secretary',            1, 1),
      (8,  'Treasurer',            1, 1),
      (9,  'Class Representative', 1, 1),
      (11, 'President',            1, 1),
      (14, 'President',            1, 1);
  `)

  await db.exec(gate018)
  await db.exec(extractFunction(rpcs016b, 'CREATE OR REPLACE FUNCTION public.update_attendance_summary('))
  await db.exec(extractFunction(rpcs016b, 'CREATE OR REPLACE FUNCTION public.delete_event('))
  await db.exec(scan021)
  await db.exec(codes025)
  await db.exec(verify029)
  await db.exec(cases030)
  await db.exec(creation035)

  // Mirror pre-036 RLS policies (016) and grants (both staging update(status) and direct table write grants).
  await db.exec(`
    alter table public.events enable row level security;
    create policy events_select on public.events
      for select using (public.current_is_super_admin() or org_id = public.current_org_id());
    create policy events_insert on public.events
      for insert with check (public.current_is_super_admin() or (public.can_create_events() and org_id = public.current_org_id()));
    create policy events_update on public.events
      for update
      using (public.current_is_super_admin() or (public.can_create_events() and org_id = public.current_org_id()))
      with check (public.current_is_super_admin() or (public.can_create_events() and org_id = public.current_org_id()));
    create policy events_delete on public.events
      for delete using (public.current_is_super_admin() or (public.can_create_events() and org_id = public.current_org_id()));

    revoke all on public.events from public, anon, authenticated;
    grant select, insert, update on public.events to authenticated;
    grant update(status) on public.events to authenticated;
    grant all on public.events to service_role;

    revoke execute on function public.create_event(text,text,text,text,boolean,text,text,text,text,boolean,text,text,text,text,text) from public, anon;
    grant execute on function public.create_event(text,text,text,text,boolean,text,text,text,text,boolean,text,text,text,text,text) to authenticated;
    revoke execute on function public.delete_event(text) from public, anon;
    grant execute on function public.delete_event(text) to authenticated;
  `)

  return db
}

async function asRole<T>(db: PGlite, role: 'authenticated' | 'anon', uid: string | null, run: () => Promise<T>): Promise<T> {
  await db.exec('begin')
  try {
    await db.query("select set_config('test.uid', $1, true)", [uid ?? ''])
    await db.exec(`set local role ${role}`)
    const result = await run()
    await db.exec('commit')
    return result
  } catch (error) {
    await db.exec('rollback')
    throw error
  }
}

async function transition(
  db: PGlite,
  uid: string | null,
  params: { org: number; eventId: string; expected: string | null; status: string | null; reason?: string | null },
  role: 'authenticated' | 'anon' = 'authenticated',
) {
  return asRole(db, role, uid, async () => {
    const res = await db.query<EventRow>(
      'select * from public.transition_event($1, $2, $3, $4, $5)',
      [params.org, params.eventId, params.expected, params.status, params.reason ?? null],
    )
    return res.rows[0]
  })
}

async function createEventRpc(db: PGlite, uid: string, date: string, status?: string | null) {
  return asRole(db, 'authenticated', uid, async () => {
    const sql = status === undefined
      ? `select * from public.create_event('Assembly','Desc',$1,'Gym',true,'08:00','09:00','11:30','12:30',false,'13:00','14:00','16:30','17:30')`
      : `select * from public.create_event('Assembly','Desc',$1,'Gym',true,'08:00','09:00','11:30','12:30',false,'13:00','14:00','16:30','17:30',$2)`
    const res = await db.query<EventRow>(sql, status === undefined ? [date] : [date, status])
    return res.rows[0]
  })
}

it('applies 036 twice in isolation, updates inventory checks, blocks direct/create bypasses and preserves records, scanner, deletion and grants', async () => {
  const pg = await createTestDb()
  try {
    const { rows: [dates] } = await pg.query<{ today: string; yesterday: string }>(`
      select to_char((now() at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as today,
             to_char(((now() at time zone 'Asia/Manila')::date - 1), 'YYYY-MM-DD') as yesterday
    `)

    // Pre-existing legacy records before migration 036.
    await pg.query(`
      insert into public.events (event_id, event_name, event_date, has_am_session, am_timein_start, am_timein_cutoff, am_timeout_start, am_timeout_cutoff, has_pm_session, created_by, status, org_id, completed_at) values
        ('EVT-LEGACY-ZERO', 'Legacy Zero Sessions', '2025-09-01', 0, null, null, null, null, 0, 2, 'upcoming', 1, null),
        ('EVT-LEGACY-DONE', 'Legacy Completed',     '2025-10-01', 1, '08:00', '09:00', '11:30', '12:30', 0, 2, 'completed', 1, null),
        ('EVT-SCAN',        'Scanner Event',        $1,           1, '00:00', '23:58', '23:58', '23:59', 0, 2, 'upcoming', 1, null),
        ('EVT-DEL',         'Deletable Event',      $2,           1, '08:00', '09:00', '11:30', '12:30', 0, 2, 'upcoming', 1, null)
    `, [dates.today, dates.yesterday])
    await pg.query(`
      insert into public.attendance (record_id, student_id, student_name, section, event_id, session_type, scan_time, attendance_date, scanned_by, status, org_id)
      values ('ATT-LEGACY-1', '2023010', 'Plain Student', 'AI11', 'EVT-LEGACY-DONE', 'am_in', '2025-10-01T08:05:00+08:00', '2025-10-01', 2, 'Present', 1)
    `)

    // Before 036: inventory reports 036 false and 035 true.
    const beforeChecks = (await pg.query<{ check_name: string; present: boolean }>(inventory)).rows
    expect(beforeChecks).toContainEqual({ check_name: '035 event schedule validation', present: true })
    expect(beforeChecks).toContainEqual({ check_name: '036 event lifecycle', present: false })

    // Apply migration 036 TWICE to guarantee idempotency.
    await pg.exec(lifecycle036)
    await pg.exec(lifecycle036)

    const afterChecks = (await pg.query<{ check_name: string; present: boolean }>(inventory)).rows
    expect(afterChecks).toContainEqual({ check_name: '035 event schedule validation', present: true })
    expect(afterChecks).toContainEqual({ check_name: '036 event lifecycle', present: true })
    expect(afterChecks).toContainEqual({ check_name: '030 reviews', present: true })

    // Existing records and legacy null completed_at remain untouched by migration.
    const legacy = await pg.query<{ event_id: string; status: string; completed_at: Date | null }>(
      "select event_id, status, completed_at from public.events where event_id in ('EVT-LEGACY-ZERO','EVT-LEGACY-DONE') order by event_id",
    )
    expect(legacy.rows).toEqual([
      { event_id: 'EVT-LEGACY-DONE', status: 'completed', completed_at: null },
      { event_id: 'EVT-LEGACY-ZERO', status: 'upcoming', completed_at: null },
    ])
    expect((await pg.query<{ n: number }>("select count(*)::int as n from public.attendance where record_id = 'ATT-LEGACY-1'")).rows[0].n).toBe(1)

    // Direct client status updates and inserts are blocked for authenticated admins; select stays allowed.
    await expect(asRole(pg, 'authenticated', USERS.orgAdmin, () =>
      pg.query("update public.events set status = 'completed' where event_id = 'EVT-SCAN'"),
    )).rejects.toThrow(/permission denied/i)

    await expect(asRole(pg, 'authenticated', USERS.orgAdmin, () =>
      pg.query("insert into public.events (event_id, event_name, event_date, status, org_id) values ('EVT-DIRECT', 'Direct', '2026-12-28', 'completed', 1)"),
    )).rejects.toThrow(/permission denied/i)

    // Anon cannot execute transition_event or create_event (existing grants preserved).
    await expect(transition(pg, null, {
      org: 1, eventId: 'EVT-SCAN', expected: 'upcoming', status: 'completed',
    }, 'anon')).rejects.toThrow(/permission denied/i)
    await expect(asRole(pg, 'anon', null, () =>
      pg.query(`select * from public.create_event('Anon','Desc',$1,'Gym',true,'08:00','09:00','11:30','12:30',false,'13:00','14:00','16:30','17:30')`, [dates.today]),
    )).rejects.toThrow(/permission denied/i)

    // Authenticated select still works with org scoping.
    const visible = await asRole(pg, 'authenticated', USERS.student, () =>
      pg.query<{ event_id: string }>('select event_id from public.events order by event_id'),
    )
    expect(visible.rows.map(r => r.event_id)).toContain('EVT-SCAN')

    // create_event bypasses with non-upcoming status are rejected cleanly without side effects.
    const auditBefore = (await pg.query<{ n: number }>('select count(*)::int as n from public.audit_logs')).rows[0].n
    for (const badStatus of ['active', 'completed', 'cancelled', 'draft', null]) {
      await expect(createEventRpc(pg, USERS.orgAdmin, dates.today, badStatus)).rejects.toThrow(/must start as upcoming/i)
    }
    expect((await pg.query<{ n: number }>('select count(*)::int as n from public.audit_logs')).rows[0].n).toBe(auditBefore)
    expect((await pg.query<{ n: number }>('select count(*)::int as n from public.notifications')).rows[0].n).toBe(0)

    // create_event with default or explicit 'upcoming' still works and preserves grants + 035 validation.
    const createdDefault = await createEventRpc(pg, USERS.president, dates.today)
    expect(createdDefault.status).toBe('upcoming')
    expect(createdDefault.org_id).toBe(1)
    const createdUpcoming = await createEventRpc(pg, USERS.orgAdmin, dates.today, 'upcoming')
    expect(createdUpcoming.status).toBe('upcoming')

    // set_event_verification (029) still works after direct update revoke.
    await asRole(pg, 'authenticated', USERS.orgAdmin, () =>
      pg.query("select public.set_event_verification(1, 'EVT-SCAN', true)"),
    )
    expect((await pg.query<{ verify_identity: boolean }>("select verify_identity from public.events where event_id = 'EVT-SCAN'")).rows[0].verify_identity).toBe(true)
    await asRole(pg, 'authenticated', USERS.orgAdmin, () =>
      pg.query("select public.set_event_verification(1, 'EVT-SCAN', false)"),
    )

    // Scanner (record_scan) still works on active/upcoming events, rejects cancelled/completed, works after restore.
    await transition(pg, USERS.orgAdmin, { org: 1, eventId: 'EVT-SCAN', expected: 'upcoming', status: 'active' })
    const scanOk = await asRole(pg, 'authenticated', USERS.secretary, () =>
      pg.query<{ record_scan: { status: string } }>(
        "select public.record_scan('2023010', 'EVT-SCAN', 'am_in', null)",
      ),
    )
    expect(scanOk.rows[0].record_scan.status).toBe('ok')

    await transition(pg, USERS.orgAdmin, { org: 1, eventId: 'EVT-SCAN', expected: 'active', status: 'cancelled', reason: 'Weather' })
    await expect(asRole(pg, 'authenticated', USERS.secretary, () =>
      pg.query("select public.record_scan('2023009', 'EVT-SCAN', 'am_in', null)"),
    )).rejects.toThrow(/Event cancelled/i)

    await transition(pg, USERS.orgAdmin, { org: 1, eventId: 'EVT-SCAN', expected: 'cancelled', status: 'upcoming', reason: 'Cleared' })
    const scanAfterRestore = await asRole(pg, 'authenticated', USERS.secretary, () =>
      pg.query<{ record_scan: { status: string } }>(
        "select public.record_scan('2023009', 'EVT-SCAN', 'am_in', null)",
      ),
    )
    expect(scanAfterRestore.rows[0].record_scan.status).toBe('ok')

    await transition(pg, USERS.orgAdmin, { org: 1, eventId: 'EVT-SCAN', expected: 'upcoming', status: 'completed' })
    await expect(asRole(pg, 'authenticated', USERS.secretary, () =>
      pg.query("select public.record_scan('2023008', 'EVT-SCAN', 'am_in', null)"),
    )).rejects.toThrow(/Event closed/i)

    // Deletion (delete_event) still works and preserves grants.
    const deleted = await asRole(pg, 'authenticated', USERS.orgAdmin, () =>
      pg.query<{ delete_event: boolean }>("select public.delete_event('EVT-DEL')"),
    )
    expect(deleted.rows[0].delete_event).toBe(true)
    expect((await pg.query("select 1 from public.events where event_id = 'EVT-DEL'")).rows).toHaveLength(0)
  } finally {
    await pg.close()
  }
}, 25_000)

it('enforces current org, active membership, admin-tier permissions and tenant isolation', async () => {
  const pg = await createTestDb()
  try {
    await pg.exec(lifecycle036)
    const { rows: [{ today }] } = await pg.query<{ today: string }>(
      "select to_char((now() at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as today",
    )
    await pg.query(`
      insert into public.events (event_id, event_name, event_date, created_by, status, org_id) values
        ('EVT-O1', 'Org 1 Event', $1, 2, 'upcoming', 1),
        ('EVT-O2', 'Org 2 Event', $1, 13, 'upcoming', 2)
    `, [today])

    // Unauthenticated, inactive, student, rep, DIGITS officers, suspended President, cross-org roles all rejected.
    const deniedUsers: (string | null)[] = [
      null,
      USERS.inactiveAdmin,
      USERS.student,
      USERS.classRep,
      USERS.secretary,
      USERS.treasurer,
      USERS.suspendedPres,
    ]
    for (const uid of deniedUsers) {
      await expect(transition(pg, uid, {
        org: 1, eventId: 'EVT-O1', expected: 'upcoming', status: 'completed',
      })).rejects.toThrow(/Not authorized/i)
    }

    // Tenant boundary checks.
    // Org 1 admin passing p_org=2 (not current_org_id) -> denied.
    await expect(transition(pg, USERS.orgAdmin, {
      org: 2, eventId: 'EVT-O2', expected: 'upcoming', status: 'completed',
    })).rejects.toThrow(/Not authorized/i)
    // Org 1 admin targeting Org 2 event under p_org=1 -> Event not found (no leak).
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-O2', expected: 'upcoming', status: 'completed',
    })).rejects.toThrow(/Event not found/i)
    // Super admin in Org 1 passing p_org=2 -> denied; targeting Org 2 event under p_org=1 -> Event not found.
    await expect(transition(pg, USERS.superAdmin, {
      org: 2, eventId: 'EVT-O2', expected: 'upcoming', status: 'completed',
    })).rejects.toThrow(/Not authorized/i)
    await expect(transition(pg, USERS.superAdmin, {
      org: 1, eventId: 'EVT-O2', expected: 'upcoming', status: 'completed',
    })).rejects.toThrow(/Event not found/i)
    // Org 1 President whose active org switched to Org 2 (not admin in Org 2) -> denied in both orgs.
    await expect(transition(pg, USERS.org1PresInOrg2, {
      org: 2, eventId: 'EVT-O2', expected: 'upcoming', status: 'completed',
    })).rejects.toThrow(/Not authorized/i)
    await expect(transition(pg, USERS.org1PresInOrg2, {
      org: 1, eventId: 'EVT-O1', expected: 'upcoming', status: 'completed',
    })).rejects.toThrow(/Not authorized/i)

    // Suspended member cannot bypass via create_event either.
    await expect(createEventRpc(pg, USERS.suspendedPres, today)).rejects.toThrow(/Not authorized/i)

    // Every admin-tier role in Org 1 succeeds.
    await transition(pg, USERS.president, { org: 1, eventId: 'EVT-O1', expected: 'upcoming', status: 'active' })
    await transition(pg, USERS.vp, { org: 1, eventId: 'EVT-O1', expected: 'active', status: 'cancelled', reason: 'VP cancel' })
    await transition(pg, USERS.pio, { org: 1, eventId: 'EVT-O1', expected: 'cancelled', status: 'upcoming', reason: 'PIO restore' })
    await transition(pg, USERS.deputyPio, { org: 1, eventId: 'EVT-O1', expected: 'upcoming', status: 'completed' })
    await transition(pg, USERS.superAdmin, { org: 1, eventId: 'EVT-O1', expected: 'completed', status: 'upcoming', reason: 'Super reopen' })
    await transition(pg, USERS.orgAdmin, { org: 1, eventId: 'EVT-O1', expected: 'upcoming', status: 'completed' })

    // Org 2 admin manages Org 2 event cleanly.
    const o2 = await transition(pg, USERS.org2Admin, { org: 2, eventId: 'EVT-O2', expected: 'upcoming', status: 'active' })
    expect(o2).toMatchObject({ event_id: 'EVT-O2', org_id: 2, status: 'active' })
  } finally {
    await pg.close()
  }
}, 25_000)

it('enforces optimistic status conflicts, Manila start date, allowed transitions, trimmed reasons and full audit records', async () => {
  const pg = await createTestDb()
  try {
    await pg.exec(lifecycle036)
    const { rows: [dates] } = await pg.query<{ today: string; yesterday: string; tomorrow: string }>(`
      select to_char((now() at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as today,
             to_char(((now() at time zone 'Asia/Manila')::date - 1), 'YYYY-MM-DD') as yesterday,
             to_char(((now() at time zone 'Asia/Manila')::date + 1), 'YYYY-MM-DD') as tomorrow
    `)
    await pg.query(`
      insert into public.events (event_id, event_name, event_date, created_by, status, org_id) values
        ('EVT-TODAY', 'Today Event',     $1, 2, 'upcoming', 1),
        ('EVT-PAST',  'Past Event',      $2, 2, 'upcoming', 1),
        ('EVT-NEXT',  'Tomorrow Event',  $3, 2, 'upcoming', 1),
        ('EVT-NULL',  'Legacy Null Row', $1, 2, null,       1)
    `, [dates.today, dates.yesterday, dates.tomorrow])

    // Session timezone independence: even in America/New_York, Manila date governs upcoming -> active.
    await pg.exec("set time zone 'America/New_York'")
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-PAST', expected: 'upcoming', status: 'active',
    })).rejects.toThrow(/scheduled date/i)
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-NEXT', expected: 'upcoming', status: 'active',
    })).rejects.toThrow(/scheduled date/i)

    const started = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'upcoming', status: 'active',
    })
    expect(started.status).toBe('active')

    // Legacy null status matches expected 'upcoming', rejects mismatch 'active'.
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-NULL', expected: 'active', status: 'completed',
    })).rejects.toThrow(/changed from active to upcoming/i)
    const nullCompleted = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-NULL', expected: 'upcoming', status: 'completed',
    })
    expect(nullCompleted.status).toBe('completed')

    // Invalid transitions from active: active -> upcoming, active -> active.
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'active', status: 'upcoming', reason: 'Not allowed',
    })).rejects.toThrow(/Cannot change event status from active to upcoming/i)
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'active', status: 'active',
    })).rejects.toThrow(/Cannot change event status from active to active/i)

    // Cancel requires a non-blank trimmed reason.
    for (const blank of [null, '', '   ', ' \t\n ']) {
      await expect(transition(pg, USERS.orgAdmin, {
        org: 1, eventId: 'EVT-TODAY', expected: 'active', status: 'cancelled', reason: blank,
      })).rejects.toThrow(/Provide a reason to cancel/i)
    }

    // Stale expected status conflict after another admin transitions the event.
    await transition(pg, USERS.president, {
      org: 1, eventId: 'EVT-TODAY', expected: 'active', status: 'cancelled', reason: '  Heavy rain \n ',
    })
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'active', status: 'completed',
    })).rejects.toThrow(/changed from active to cancelled/i)

    // Invalid transitions from cancelled: cancelled -> active, cancelled -> completed, cancelled -> cancelled.
    for (const bad of ['active', 'completed', 'cancelled']) {
      await expect(transition(pg, USERS.orgAdmin, {
        org: 1, eventId: 'EVT-TODAY', expected: 'cancelled', status: bad, reason: 'Blocked',
      })).rejects.toThrow(/Cannot change event status/i)
    }

    // Restore (cancelled -> upcoming) requires trimmed reason.
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'cancelled', status: 'upcoming', reason: '  \t ',
    })).rejects.toThrow(/Provide a reason to restore/i)
    await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'cancelled', status: 'upcoming', reason: '  Weather cleared  ',
    })

    // Invalid transitions from upcoming & invalid status values.
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'upcoming', status: 'upcoming',
    })).rejects.toThrow(/Cannot change event status/i)
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'upcoming', status: 'archived',
    })).rejects.toThrow(/Invalid event status/i)

    // Complete -> invalid hops -> reopen requires trimmed reason.
    await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'upcoming', status: 'completed',
    })
    for (const bad of ['active', 'cancelled', 'completed']) {
      await expect(transition(pg, USERS.orgAdmin, {
        org: 1, eventId: 'EVT-TODAY', expected: 'completed', status: bad, reason: 'Blocked',
      })).rejects.toThrow(/Cannot change event status/i)
    }
    await expect(transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-TODAY', expected: 'completed', status: 'upcoming', reason: '   ',
    })).rejects.toThrow(/Provide a reason to reopen/i)
    await transition(pg, USERS.vp, {
      org: 1, eventId: 'EVT-TODAY', expected: 'completed', status: 'upcoming', reason: '\tRecount attendance\n',
    })

    // Non-today upcoming events can still be cancelled or completed directly.
    await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-NEXT', expected: 'upcoming', status: 'cancelled', reason: 'Venue conflict',
    })
    await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-PAST', expected: 'upcoming', status: 'completed',
    })

    // Audit records exist ONLY for the 8 succeeded transitions, with actor, timestamp, org, trimmed reason, old/new.
    const audits = await pg.query<{ user_id: number; org_id: number; action: string; details: string; created_at: string }>(
      "select user_id, org_id, action, details, created_at from public.audit_logs where action = 'transition_event' order by id asc",
    )
    expect(audits.rows).toHaveLength(8)

    const parsed = audits.rows.map(r => ({
      user_id: r.user_id,
      org_id: r.org_id,
      created_at: r.created_at,
      detail: JSON.parse(r.details) as AuditDetail,
    }))
    for (const entry of parsed) {
      expect(entry.created_at).toBeTruthy()
      expect(entry.detail.actor).toBe(entry.user_id)
      expect(entry.detail.org_id).toBe(entry.org_id)
      expect(Date.parse(entry.detail.timestamp)).not.toBeNaN()
    }
    expect(parsed[0].detail).toMatchObject({
      event_id: 'EVT-TODAY', actor: 2, org_id: 1, old_status: 'upcoming', new_status: 'active', reason: null,
    })
    expect(parsed[2].detail).toMatchObject({
      event_id: 'EVT-TODAY', actor: 3, org_id: 1, old_status: 'active', new_status: 'cancelled', reason: 'Heavy rain',
    })
    expect(parsed[3].detail).toMatchObject({
      event_id: 'EVT-TODAY', actor: 2, org_id: 1, old_status: 'cancelled', new_status: 'upcoming', reason: 'Weather cleared',
    })
    expect(parsed[5].detail).toMatchObject({
      event_id: 'EVT-TODAY', actor: 4, org_id: 1, old_status: 'completed', new_status: 'upcoming', reason: 'Recount attendance',
    })
  } finally {
    await pg.close()
  }
}, 25_000)

it('preserves completion timestamps and 030 correction deadlines across reopen and recompletion, including legacy null deadlines', async () => {
  const pg = await createTestDb()
  try {
    await pg.exec(lifecycle036)
    const { rows: [{ today, plus7 }] } = await pg.query<{ today: string; plus7: string }>(`
      select to_char((now() at time zone 'Asia/Manila')::date, 'YYYY-MM-DD') as today,
             to_char(((now() at time zone 'Asia/Manila')::date + 7), 'YYYY-MM-DD') as plus7
    `)

    // 1) Modern completed event with historical completed_at (2025-11-10 Manila -> deadline 2025-11-17)
    // 2) Legacy completed event with NULL completed_at (event_date 2025-10-01 -> deadline 2025-10-08)
    // 3) Brand-new event cancelled/restored before its first completion -> gets fresh deadline on first complete
    await pg.query(`
      insert into public.events (event_id, event_name, event_date, created_by, status, org_id, completed_at) values
        ('EVT-MODERN-DONE', 'Modern Completed', '2025-11-08', 2, 'completed', 1, '2025-11-10T02:00:00Z'),
        ('EVT-LEGACY-NULL', 'Legacy Null Done', '2025-10-01', 2, 'completed', 1, null),
        ('EVT-FRESH',       'Fresh Event',      $1,           2, 'upcoming',  1, null)
    `, [today])

    const listCases = (eventId: string) => asRole(pg, 'authenticated', USERS.student, async () => {
      const res = await pg.query<{ attendance_cases: { deadline: string; canRequest: boolean } }>(
        "select public.attendance_cases(1, $1, 'list', '{}'::jsonb)",
        [eventId],
      )
      return res.rows[0].attendance_cases
    })

    // Verify initial deadlines before any transitions.
    expect(await listCases('EVT-MODERN-DONE')).toMatchObject({ deadline: '2025-11-17', canRequest: false })
    expect(await listCases('EVT-LEGACY-NULL')).toMatchObject({ deadline: '2025-10-08', canRequest: false })

    // Reopen -> cancel -> restore -> recomplete the modern event: original completed_at and deadline stay fixed.
    const modernReopened = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-MODERN-DONE', expected: 'completed', status: 'upcoming', reason: 'Check log',
    })
    expect(new Date(modernReopened.completed_at!).toISOString()).toBe('2025-11-10T02:00:00.000Z')
    await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-MODERN-DONE', expected: 'upcoming', status: 'cancelled', reason: 'Temporary hold',
    })
    await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-MODERN-DONE', expected: 'cancelled', status: 'upcoming', reason: 'Resume',
    })
    const modernRecompleted = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-MODERN-DONE', expected: 'upcoming', status: 'completed',
    })
    expect(new Date(modernRecompleted.completed_at!).toISOString()).toBe('2025-11-10T02:00:00.000Z')
    expect(await listCases('EVT-MODERN-DONE')).toMatchObject({ deadline: '2025-11-17', canRequest: false })

    // Reopen -> recomplete the legacy NULL-completed_at event: deadline stays 2025-10-08 and is NOT extended to today+7.
    const legacyReopened = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-LEGACY-NULL', expected: 'completed', status: 'upcoming', reason: 'Legacy audit',
    })
    expect(legacyReopened.completed_at).not.toBeNull()
    const legacyRecompleted = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-LEGACY-NULL', expected: 'upcoming', status: 'completed',
    })
    expect(new Date(legacyRecompleted.completed_at!).toISOString()).toBe(new Date(legacyReopened.completed_at!).toISOString())
    expect(await listCases('EVT-LEGACY-NULL')).toMatchObject({ deadline: '2025-10-08', canRequest: false })

    // Fresh event cancelled and restored BEFORE ever being completed still captures now() on its first completion.
    const freshCancelled = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-FRESH', expected: 'upcoming', status: 'cancelled', reason: 'Postponed',
    })
    expect(freshCancelled.completed_at).toBeNull()
    const freshRestored = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-FRESH', expected: 'cancelled', status: 'upcoming', reason: 'Back on',
    })
    expect(freshRestored.completed_at).toBeNull()
    const freshCompleted = await transition(pg, USERS.orgAdmin, {
      org: 1, eventId: 'EVT-FRESH', expected: 'upcoming', status: 'completed',
    })
    expect(freshCompleted.completed_at).not.toBeNull()
    expect(await listCases('EVT-FRESH')).toMatchObject({ deadline: plus7, canRequest: true })
  } finally {
    await pg.close()
  }
}, 25_000)
