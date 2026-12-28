import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'
import foundation from '../../supabase/migrations/026_finance_foundations.sql?raw'
import cases from '../../supabase/migrations/030_attendance_cases.sql?raw'
import stations from '../../supabase/migrations/032_attendance_stations.sql?raw'
import hardening from '../../supabase/migrations/034_p0_access_hardening.sql?raw'

test('P0 access-control hardening migration enforces RLS, active memberships, super-admin status, and active orgs', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns text language sql as $$
        select nullif(current_setting('test.actor', true), '')
      $$;

      create table public.organizations(
        id integer primary key,
        is_active boolean not null default true,
        slug text not null
      );
      create table public.users(
        id integer primary key,
        student_id text not null unique,
        first_name text not null,
        last_name text not null,
        email text,
        contact text,
        photo text,
        org_id integer not null references public.organizations(id),
        auth_user_id text unique,
        is_active integer not null default 1,
        is_verified integer not null default 1,
        is_admin integer not null default 0,
        is_super_admin boolean not null default false
      );
      create table public.memberships(
        user_id integer not null references public.users(id),
        org_id integer not null references public.organizations(id),
        is_admin boolean not null default false,
        status text not null default 'active',
        primary key(user_id, org_id)
      );
      create table public.officer_roles(
        user_id integer not null references public.users(id),
        org_id integer not null references public.organizations(id),
        role text not null,
        is_active integer not null default 1
      );
      create table public.events(
        event_id text primary key,
        org_id integer not null references public.organizations(id),
        event_name text not null,
        event_date text not null,
        status text not null,
        completed_at timestamptz
      );
      create table public.attendance(
        id integer primary key,
        org_id integer not null,
        event_id text not null,
        student_id text not null,
        scanned_by integer
      );
      create table public.attendance_summary(
        org_id integer not null,
        student_id text not null,
        event_id text not null,
        overall_status text,
        updated_at text,
        primary key(student_id, event_id)
      );
      create table public.sanctions(
        sanction_id text primary key,
        org_id integer not null,
        event_id text not null,
        student_id text not null
      );
      create table public.audit_logs(
        id serial primary key,
        user_id integer,
        org_id integer,
        action text,
        details text
      );
      create table public.notifications(
        id serial primary key,
        user_id integer,
        org_id integer,
        type text,
        title text,
        message text,
        link text
      );

      alter table public.users enable row level security;
      grant usage on schema public to authenticated;
      grant select, update on public.users to authenticated;

      create or replace function public.current_profile_id()
        returns integer language sql stable security definer set search_path = '' as $$
          select id from public.users where auth_user_id = auth.uid()::text and is_active = 1 limit 1;
      $$;
      create or replace function public.current_org_id()
        returns integer language sql stable security definer set search_path = '' as $$
          select org_id from public.users where auth_user_id = auth.uid()::text and is_active = 1 limit 1;
      $$;
      create or replace function public.is_member_of_org(p_user_id integer, p_org_id integer)
        returns boolean language sql stable security definer set search_path = '' as $$
          select exists (
            select 1 from public.memberships
            where user_id = p_user_id and org_id = p_org_id and status = 'active'
          );
      $$;
      create or replace function public.current_is_super_admin()
        returns boolean language sql stable security definer set search_path = '' as $$
          select coalesce(
            (select is_super_admin from public.users where auth_user_id = auth.uid()::text limit 1),
            false
          );
      $$;
      create or replace function public.current_is_admin()
        returns boolean language sql stable security definer set search_path = '' as $$
          select public.current_is_super_admin() or coalesce(
            (select m.is_admin from public.users u
              join public.memberships m on m.user_id = u.id and m.org_id = u.org_id
              where u.auth_user_id = auth.uid()::text and u.is_active = 1 and m.status = 'active'
              limit 1),
            false
          );
      $$;
      create or replace function public.current_is_officer()
        returns boolean language sql stable security definer set search_path = '' as $$
          select exists (
            select 1 from public.officer_roles r
            join public.users u on u.id = r.user_id
            where u.auth_user_id = auth.uid()::text and u.is_active = 1
              and r.is_active = 1 and r.org_id = u.org_id
          );
      $$;

      create policy users_select on public.users
        for select to authenticated
        using (
          auth.uid()::text = auth_user_id
          or public.current_is_super_admin()
          or public.current_is_admin()
        );

      insert into public.organizations values (1, true, 'digits'), (2, true, 'other');
      insert into public.users values
        (1, 'ADMIN001', 'Org', 'Admin', 'admin@example.test', null, null, 1, 'admin', 1, 1, 1, false),
        (2, '9999002', 'Fin', 'Officer', 'fin@example.test', null, null, 1, 'finance', 1, 1, 0, false),
        (3, '9999003', 'Stu', 'One', 'stu@example.test', '0917', null, 1, 'student', 1, 1, 0, false),
        (4, '9999004', 'Super', 'Admin', 'super@example.test', null, null, 1, 'super', 1, 1, 1, true),
        (5, '9999005', 'Off', 'Scanner', 'off@example.test', null, null, 1, 'officer', 1, 1, 0, false),
        (6, '9999006', 'Off', 'Inactive', 'inactive@example.test', null, null, 1, 'inactive', 0, 1, 0, false);
      insert into public.memberships values
        (1, 1, true, 'active'),
        (2, 1, false, 'active'),
        (3, 1, false, 'active'),
        (4, 1, true, 'active'),
        (5, 1, false, 'active'),
        (6, 1, false, 'active');
      insert into public.officer_roles values
        (2, 1, 'Treasurer', 1),
        (5, 1, 'Secretary', 1);
      insert into public.events values
        ('EVT-1', 1, 'Orientation', '2026-08-20', 'ongoing', null);
    `)

    await db.exec(foundation)
    await db.exec(cases)
    await db.exec(stations)
    // Apply 034 twice to verify idempotency.
    await db.exec(hardening)
    await db.exec(hardening)

    await db.exec(`
      insert into atenza_finance.periods(org_id, year_start, term, starts, ends, created_by)
      values (1, 2026, 'first', '2026-08-01', '2026-12-20', 1);
    `)
    const periodId = (
      await db.query<{ id: string }>('select id from atenza_finance.periods limit 1')
    ).rows[0].id

    // P0-1: active student can update email/contact/photo only.
    await db.exec(`set role authenticated; set test.actor = 'student';`)
    const okUpdate = await db.query(
      `update public.users set email = 'new@example.test', contact = '0999', photo = 'p.png' where id = 3`,
    )
    expect(okUpdate.affectedRows).toBe(1)

    for (const stmt of [
      `update public.users set is_admin = 1 where id = 3`,
      `update public.users set is_super_admin = true where id = 3`,
      `update public.users set org_id = 2 where id = 3`,
      `update public.users set is_verified = 0 where id = 3`,
      `update public.users set student_id = '0000001' where id = 3`,
    ]) {
      await expect(db.exec(stmt)).rejects.toThrow(/permission denied/i)
    }

    // Inactive user cannot self-update under users_update policy.
    await db.exec(`set test.actor = 'inactive';`)
    const blockedInactive = await db.query(
      `update public.users set contact = '1234' where id = 6`,
    )
    expect(blockedInactive.affectedRows).toBe(0)

    // P0-3: deactivated super admin returns false.
    await db.exec(`set test.actor = 'super';`)
    expect(
      (await db.query<{ ok: boolean }>('select public.current_is_super_admin() as ok')).rows[0].ok,
    ).toBe(true)
    await db.exec(`reset role; update public.users set is_active = 0 where id = 4; set role authenticated; set test.actor = 'super';`)
    expect(
      (await db.query<{ ok: boolean }>('select public.current_is_super_admin() as ok')).rows[0].ok,
    ).toBe(false)

    // P0-2: suspended admin & student memberships blocked in 026 finance functions.
    await db.exec(`set test.actor = 'admin';`)
    expect(
      (await db.query(`select public.finance_semesters(1, 'list', '{}'::jsonb) as res`)).rows,
    ).toHaveLength(1)

    await db.exec(`reset role; update public.memberships set status = 'suspended' where user_id = 3 and org_id = 1; set role authenticated; set test.actor = 'admin';`)
    await expect(
      db.query(`select public.finance_semesters(1, 'enroll', $1::jsonb)`, [
        JSON.stringify({ period: periodId, student: 3, starts: '2026-08-01', ends: '2026-12-20' }),
      ]),
    ).rejects.toThrow(/not a member/i)

    await db.exec(`reset role; update public.memberships set status = 'active' where user_id = 3 and org_id = 1; set test.actor = 'finance';`)
    expect(
      (await db.query<{ ok: boolean }>('select atenza_finance.can_confirm(1, 3) as ok')).rows[0].ok,
    ).toBe(true)
    await db.exec(`set role authenticated;`)
    await expect(
      db.query('select atenza_finance.can_confirm(1, 3)'),
    ).rejects.toThrow(/permission denied/i)
    await db.exec(`reset role; update public.memberships set status = 'suspended' where user_id = 2 and org_id = 1; set test.actor = 'finance';`)
    expect(
      (await db.query<{ ok: boolean }>('select atenza_finance.can_confirm(1, 3) as ok')).rows[0].ok,
    ).toBe(false)
    await db.exec(`update public.memberships set status = 'active' where user_id = 2 and org_id = 1; update public.memberships set status = 'suspended' where user_id = 3 and org_id = 1; set test.actor = 'finance';`)
    await expect(
      db.query<{ ok: boolean }>('select atenza_finance.can_confirm(1, 3) as ok'),
    ).resolves.toMatchObject({ rows: [{ ok: false }] })

    await db.exec(`reset role; update public.memberships set status = 'suspended' where user_id = 1 and org_id = 1; set role authenticated; set test.actor = 'admin';`)
    await expect(
      db.query(`select public.finance_semesters(1, 'list', '{}'::jsonb)`),
    ).rejects.toThrow(/Organization administrator required/i)

    // P0-5: attendance_cases & station_control require active org and preserve 033 guards.
    await db.exec(`reset role; update public.memberships set status = 'active' where user_id in (1, 2, 3); set role authenticated; set test.actor = 'officer';`)
    expect(
      (await db.query(`select public.attendance_cases(1, 'EVT-1', 'list', '{}'::jsonb)`)).rows,
    ).toHaveLength(1)
    const stationA = '00000000-0000-0000-0000-0000000000a1'
    const stationB = '00000000-0000-0000-0000-0000000000b2'
    await db.query(`select public.station_control(1, 'EVT-1', 'pulse', $1::jsonb)`, [
      JSON.stringify({ id: stationA, label: 'Main', pending: 0, session: 'am_in' }),
    ])
    await db.exec(`set test.actor = 'admin';`)
    await db.query(`select public.station_control(1, 'EVT-1', 'lock', $1::jsonb)`, [
      JSON.stringify({ id: stationA, note: 'Security lock check' }),
    ])
    await db.exec(`set test.actor = 'officer';`)
    const pulseB = (
      await db.query<{ result: { locked: boolean } }>(
        `select public.station_control(1, 'EVT-1', 'pulse', $1::jsonb) as result`,
        [JSON.stringify({ id: stationB, label: 'Main', pending: 0, session: 'am_in' })],
      )
    ).rows[0].result
    expect(pulseB.locked).toBe(true)

    await db.exec(`reset role; update public.organizations set is_active = false where id = 1; set role authenticated; set test.actor = 'officer';`)
    await expect(
      db.query(`select public.attendance_cases(1, 'EVT-1', 'list', '{}'::jsonb)`),
    ).rejects.toThrow(/Active membership required/i)
    await expect(
      db.query(`select public.station_control(1, 'EVT-1', 'list', '{}'::jsonb)`),
    ).rejects.toThrow(/Officer required/i)

    // Verify 033 markers preserved for attendance_release_inventory.sql.
    await db.exec(`reset role;`)
    const defs = (
      await db.query<{ has_lock: boolean; has_hash: boolean }>(`
        select
          position('operator_lock_active' in pg_get_functiondef('public.station_control(integer,text,text,jsonb)'::regprocedure)) > 0 as has_lock,
          position('hashtextextended' in pg_get_functiondef('public.attendance_cases(integer,text,text,jsonb)'::regprocedure)) > 0 as has_hash
      `)
    ).rows[0]
    expect(defs.has_lock).toBe(true)
    expect(defs.has_hash).toBe(true)
  } finally {
    await db.close()
  }
}, 30_000)
