import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
import original from '../../../supabase/migrations/016b_org_scope_rpcs.sql?raw'
import migration from '../../../supabase/migrations/035_event_creation.sql?raw'
import inventory from '../../../supabase/checks/attendance_release_inventory.sql?raw'
import { eventParameters, newEventDraft, validateEvent } from './draft'
import type { EventDraft } from './draft'

const morning = { ...newEventDraft(), event_name: ' Assembly ', event_date: '2026-01-02' }
const fullDay = { ...morning, has_pm: true }

const invalid: [Partial<EventDraft>, keyof EventDraft][] = [
  [{ event_name: '  ' }, 'event_name'],
  [{ event_date: '' }, 'event_date'],
  [{ has_am: false, has_pm: false }, 'has_am'],
  [{ am_timein_start: '' }, 'am_timein_start'],
  [{ am_timein_cutoff: '08:00' }, 'am_timein_cutoff'],
  [{ am_timeout_start: '08:59' }, 'am_timeout_start'],
  [{ am_timeout_cutoff: '11:30' }, 'am_timeout_cutoff'],
  [{ pm_timein_start: '12:30' }, 'pm_timein_start'],
  [{ pm_timein_start: '12:29' }, 'pm_timein_start'],
  [{ pm_timein_cutoff: '13:00' }, 'pm_timein_cutoff'],
  [{ pm_timeout_start: '13:59' }, 'pm_timeout_start'],
  [{ pm_timeout_cutoff: '24:00' }, 'pm_timeout_cutoff'],
  [{ pm_timeout_cutoff: '17:60' }, 'pm_timeout_cutoff'],
]

it('reports the first missing, malformed, equal or out-of-order field', () => {
  for (const [patch, field] of invalid) {
    expect(validateEvent({ ...fullDay, ...patch })?.field).toBe(field)
  }
  expect(validateEvent({ ...fullDay, event_name: '', pm_timein_start: '' })?.field).toBe('event_name')
})

it('allows past and future dates, one session, and morning checkout after noon', () => {
  const afternoon = { ...fullDay, has_am: false, am_timein_start: '', event_date: '2099-12-31' }
  for (const draft of [morning, afternoon, fullDay]) {
    expect(validateEvent(draft)).toBeNull()
  }
  expect(eventParameters(afternoon)).toMatchObject({
    p_event_name: 'Assembly', p_has_am: false, p_am_timein_start: '08:00', p_has_pm: true,
  })
  expect(afternoon.am_timein_start).toBe('')
})

it('upgrades create_event in place, validates before writes and preserves organization and audit behavior', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create function current_profile_id() returns int language sql as $$select 10$$;
      create function current_org_id() returns int language sql as $$select 7$$;
      create function can_create_events() returns boolean language sql as $$select current_setting('test.allowed')='yes'$$;
      create table events(event_id text primary key,event_name text,description text,event_date text,venue text,
        has_am_session int,am_timein_start text,am_timein_cutoff text,am_timeout_start text,am_timeout_cutoff text,
        has_pm_session int,pm_timein_start text,pm_timein_cutoff text,pm_timeout_start text,pm_timeout_cutoff text,
        created_by int,status text,org_id int);
      create table users(id int,is_active int);
      create table memberships(user_id int,org_id int,status text);
      create table notifications(user_id int,type text,title text,message text,link text,org_id int);
      create table audit_logs(user_id int,action text,details text,org_id int);
      insert into users values(10,1),(11,1),(12,1),(13,0);
      insert into memberships values(10,7,'active'),(11,7,'active'),(12,8,'active'),(13,7,'active');
      insert into events(event_id,has_am_session,has_pm_session) values('legacy',0,0);
      set test.allowed='no';
    `)
    const start = original.indexOf('CREATE OR REPLACE FUNCTION public.create_event(')
    await db.exec(original.slice(start, original.indexOf('END; $function$;', start) + 'END; $function$;'.length))
    await db.exec(migration)
    await db.exec(migration)
    expect((await db.query(inventory)).rows).toContainEqual({ check_name: '035 event schedule validation', present: true })

    const create = (params: Record<string, string | boolean | null>) => {
      const args = Object.keys(params).map((name, i) => `${name} => $${i + 1}`)
      return db.query(`select * from create_event(${args.join(',')})`, Object.values(params))
    }
    await expect(create(eventParameters(morning))).rejects.toThrow(/Not authorized/)
    await db.exec("set test.allowed='yes'")
    for (const [patch] of invalid) {
      await expect(create(eventParameters({ ...fullDay, ...patch }))).rejects.toThrow(/event|session|Session/)
    }
    await expect(create({ ...eventParameters(fullDay), p_pm_timeout_start: null })).rejects.toThrow(/HH:MM/)
    expect((await db.query('select event_id from events')).rows).toEqual([{ event_id: 'legacy' }])
    expect((await db.query('select * from audit_logs')).rows).toEqual([])
    expect((await db.query('select * from notifications')).rows).toEqual([])

    for (const draft of [morning, fullDay, { ...fullDay, has_am: false }]) {
      const result = await create(eventParameters(draft))
      expect(result.rows[0]).toMatchObject({
        event_name: 'Assembly', created_by: 10, org_id: 7, status: 'upcoming',
        has_am_session: Number(draft.has_am), has_pm_session: Number(draft.has_pm),
      })
    }
    expect((await db.query('select distinct user_id, org_id from notifications')).rows).toEqual([{ user_id: 11, org_id: 7 }])
    expect((await db.query('select * from notifications')).rows).toHaveLength(3)
    expect((await db.query("select * from audit_logs where action='create_event' and user_id=10 and org_id=7")).rows).toHaveLength(3)
  } finally {
    await db.close()
  }
}, 20_000)
