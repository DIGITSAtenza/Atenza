-- Staging after 026–032. Preserve existing RPC identities, grants and scan receipts.
begin;
-- finance_journal is security invoker. Do not expose evidence, notes or history.
grant usage on schema atenza_reviews to service_role;
grant select (org_id,event_id,student_id,state,finance_pending) on atenza_reviews.cases to service_role;
create index if not exists station_operator_event on atenza_reviews.stations(org_id,event_id,operator_id) where closed is null;

-- Station IDs are client-generated. An operator cannot clear a manager's lock
-- by closing a station or switching browsers. Only the existing unlock can do so.
create or replace function atenza_reviews.guard_locked_close() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.locked and old.closed is null and new.closed is not null then
    raise exception 'Ask an administrator to unlock this station first.';
  end if;
  return new;
end $$;
drop trigger if exists prevent_locked_close on atenza_reviews.stations;
create trigger prevent_locked_close before update of closed on atenza_reviews.stations
  for each row execute function atenza_reviews.guard_locked_close();

do $migration$
declare
  body text;
  anchor text;
begin
  body := pg_get_functiondef('public.record_scan(text,text,text,text,uuid,int,int,text,text)'::regprocedure);
  anchor := 'if p_decision=''dismiss'' then';
  if position('AT423' in body)=0 then
    if position(anchor in body)=0 or position('Identity confirmation required' in body)=0 then
      raise exception 'Expected record_scan after migration 029'; end if;
    -- Check after the idempotent receipt lookup. A locked attempt stays retryable,
    -- never acknowledged or discarded. Independent review decisions are separate.
    body := replace(body,anchor,$guard$
      if p_decision is null then
        perform 1 from atenza_reviews.stations s where s.org_id=tenant and s.event_id=p_event_id
          and s.operator_id=actor and s.closed is null order by s.id for share;
        if exists(select from atenza_reviews.stations s where s.org_id=tenant and s.event_id=p_event_id
          and s.operator_id=actor and s.closed is null and s.locked) then
          raise exception 'Station locked. Ask an administrator to unlock it before syncing.' using errcode='AT423';
        end if;
      end if;
    $guard$ || anchor);
    execute body;
  end if;

  body := pg_get_functiondef('public.station_control(int,text,text,jsonb)'::regprocedure);
  anchor := 'if result is null then raise exception ''Station unavailable''; end if;';
  if position('operator_lock_active' in body)=0 then
    if position(anchor in body)=0 then raise exception 'Expected station_control after 032'; end if;
    execute replace(body,anchor,anchor || $pulse$
    -- operator_lock_active: report the effective lock even on a new device.
    if exists(select from atenza_reviews.stations t where t.org_id=p_org and t.event_id=p_event
       and t.operator_id=uid and t.locked and t.closed is null) then
      result:=jsonb_set(result,'{locked}','true'::jsonb);
    end if;
    $pulse$);
  end if;

  -- Serialize final decisions with the same student/event lock as record_scan.
  body := pg_get_functiondef('public.attendance_cases(int,text,text,jsonb)'::regprocedure);
  anchor := 'select overall_status into old_mark from public.attendance_summary where org_id=p_org and student_id=c.student_id';
  if position('hashtextextended' in body)=0 then
    if position(anchor in body)=0 then raise exception 'Expected attendance_cases after 030'; end if;
    execute replace(body,anchor,$decision$
      perform pg_advisory_xact_lock(hashtextextended(p_event || ':' || c.student_id, 1));
    $decision$ || anchor);
  end if;

  -- Rebuild session timestamps and classifications from scans, then preserve the
  -- final adjudicated overall mark. Do not fabricate or remove individual scans.
  body := pg_get_functiondef('public.update_attendance_summary(text,text)'::regprocedure);
  anchor := 'INSERT INTO public.attendance_summary (';
  if position('atenza_reviews.cases' in body)=0 then
    if position(anchor in body)=0 or position('v_overall' in body)=0 then
      raise exception 'Unexpected attendance summary definition'; end if;
    execute replace(body,anchor,$summary$
      v_overall := coalesce((select r.proposed from atenza_reviews.cases r
        where r.org_id=v_org and r.event_id=p_event_id and r.student_id=p_student_id and r.state='approved'
        order by r.decided desc, r.id desc limit 1), v_overall);
    $summary$ || anchor);
  end if;

  -- This snapshot is service-role only. Include the exact student/period hold
  -- in the ledger revision so a new review invalidates stale release requests.
  body := pg_get_functiondef('public.finance_journal(uuid,int,uuid,text,jsonb)'::regprocedure);
  anchor := '''periods'',array(select year_start';
  if position('attendanceHolds' in body)=0 then
    if position(anchor in body)=0 then raise exception 'Expected finance_journal after 028'; end if;
    execute replace(body,anchor,$holds$
      'attendanceHolds',array(select distinct jsonb_build_object('student',c.student_id,'period',p.year_start||' '||p.term)
        from atenza_reviews.cases c join public.events e on e.org_id=c.org_id and e.event_id=c.event_id
        join atenza_finance.periods p on p.org_id=c.org_id and e.event_date between p.starts::text and p.ends::text
        where c.org_id=p_org and (c.state in ('submitted','reviewing') or c.finance_pending) order by 1),
    $holds$ || anchor);
  end if;
end $migration$;
commit;
