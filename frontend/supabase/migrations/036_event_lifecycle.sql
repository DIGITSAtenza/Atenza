-- Apply after 029, 030 and 035. Enforces audited, org-scoped event lifecycle transitions,
-- blocks direct client event writes and create_event status bypasses, and preserves
-- completion timestamps (including legacy null-timestamp deadlines) across reopen/recompletion.
begin;

alter table public.events add column if not exists completed_at timestamptz;

create or replace function public.capture_completion_date() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.status = 'completed' and new.status is distinct from 'completed' then
    if old.completed_at is null
       and old.event_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       and pg_catalog.to_char(old.event_date::date, 'YYYY-MM-DD') = old.event_date then
      new.completed_at := (old.event_date::date::timestamp at time zone 'Asia/Manila');
    else
      new.completed_at := old.completed_at;
    end if;
  elsif new.status = 'completed' and old.status is distinct from 'completed' then
    new.completed_at := coalesce(old.completed_at, now());
  else
    new.completed_at := old.completed_at;
  end if;
  return new;
end $$;

drop trigger if exists event_completion_date on public.events;
create trigger event_completion_date before update on public.events
  for each row execute function public.capture_completion_date();

-- Keep the 016b/035 signature and grants while preventing non-upcoming creation bypasses.
create or replace function public.create_event(
  p_event_name text, p_description text, p_event_date text, p_venue text,
  p_has_am boolean, p_am_timein_start text, p_am_timein_cutoff text,
  p_am_timeout_start text, p_am_timeout_cutoff text,
  p_has_pm boolean, p_pm_timein_start text, p_pm_timein_cutoff text,
  p_pm_timeout_start text, p_pm_timeout_cutoff text, p_status text default 'upcoming'
) returns public.events
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor integer := public.current_profile_id();
  tenant integer := public.current_org_id();
  schedule text[] := '{}';
  clock_time text;
  previous_time text;
  created public.events%rowtype;
  notified integer;
begin
  if auth.uid() is null
     or actor is null
     or tenant is null
     or public.is_member_of_org(actor, tenant) is not true
     or public.can_create_events() is not true then
    raise exception 'Not authorized to create events';
  end if;
  if p_status is distinct from 'upcoming' then
    raise exception 'New events must start as upcoming.';
  end if;
  if p_event_name is null or p_event_name !~ '[^[:space:]]' then
    raise exception 'Enter an event name.';
  end if;
  if p_event_date is null or p_event_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or to_char(p_event_date::date, 'YYYY-MM-DD') <> p_event_date then
    raise exception 'Choose a valid event date.';
  end if;
  if p_has_am is not true and p_has_pm is not true then
    raise exception 'Enable a morning or afternoon session.';
  end if;

  -- record_scan compares Philippine-local HH:MM strings and includes the cutoff minute.
  if p_has_am then
    schedule := array[p_am_timein_start, p_am_timein_cutoff, p_am_timeout_start, p_am_timeout_cutoff];
  end if;
  if p_has_pm then
    schedule := schedule || array[p_pm_timein_start, p_pm_timein_cutoff, p_pm_timeout_start, p_pm_timeout_cutoff];
  end if;
  foreach clock_time in array schedule loop
    if clock_time is null or clock_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Use HH:MM for every enabled session time.';
    end if;
    if clock_time <= previous_time then
      raise exception 'Session times must increase strictly. Choose a time after %.', previous_time;
    end if;
    previous_time := clock_time;
  end loop;

  insert into public.events (
    event_id, event_name, description, event_date, venue,
    has_am_session, am_timein_start, am_timein_cutoff, am_timeout_start, am_timeout_cutoff,
    has_pm_session, pm_timein_start, pm_timein_cutoff, pm_timeout_start, pm_timeout_cutoff,
    created_by, status, org_id
  ) values (
    'EVT-' || to_char(now(),'YYYYMMDD') || '-' || upper(substr(md5(random()::text),1,6)),
    btrim(p_event_name), p_description, p_event_date, p_venue,
    coalesce(p_has_am,false)::int, p_am_timein_start, p_am_timein_cutoff, p_am_timeout_start, p_am_timeout_cutoff,
    coalesce(p_has_pm,false)::int, p_pm_timein_start, p_pm_timein_cutoff, p_pm_timeout_start, p_pm_timeout_cutoff,
    actor, 'upcoming', tenant
  ) returning * into created;

  insert into public.notifications (user_id, type, title, message, link, org_id)
  select u.id, 'event', created.event_name,
    p_event_date || ' • ' || coalesce(nullif(p_venue, ''), 'TBA'),
    '/events/' || created.event_id, tenant
  from public.users u
  where u.is_active = 1 and u.id <> actor
    and exists (select from public.memberships m
                where m.user_id = u.id and m.org_id = tenant and m.status = 'active');
  get diagnostics notified = row_count;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (actor, 'create_event', 'Created ' || created.event_id || ' (notified ' || notified || ')', tenant);

  return created;
end $$;

create or replace function public.transition_event(
  p_org integer,
  p_event_id text,
  p_expected_status text,
  p_status text,
  p_reason text default null
) returns public.events
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor integer := public.current_profile_id();
  ev public.events%rowtype;
  updated public.events%rowtype;
  current_status text;
  transitioned_at timestamptz := now();
  today_manila text;
  clean_reason text;
begin
  if auth.uid() is null
     or actor is null
     or p_org is null
     or p_org is distinct from public.current_org_id()
     or public.is_member_of_org(actor, p_org) is not true
     or public.can_create_events() is not true then
    raise exception 'Not authorized to manage events.';
  end if;

  if p_expected_status is null
     or p_expected_status not in ('upcoming', 'active', 'completed', 'cancelled')
     or p_status is null
     or p_status not in ('upcoming', 'active', 'completed', 'cancelled') then
    raise exception 'Invalid event status.';
  end if;

  select * into ev
  from public.events
  where org_id = p_org and event_id = p_event_id
  for update;
  if not found then
    raise exception 'Event not found.';
  end if;

  current_status := coalesce(ev.status, 'upcoming');
  if current_status is distinct from p_expected_status then
    raise exception 'Event status changed from % to %. Refresh and try again.', p_expected_status, current_status;
  end if;

  if not (
    (current_status = 'upcoming' and p_status in ('active', 'completed', 'cancelled'))
    or (current_status = 'active' and p_status in ('completed', 'cancelled'))
    or (current_status in ('completed', 'cancelled') and p_status = 'upcoming')
  ) then
    raise exception 'Cannot change event status from % to %.', current_status, p_status;
  end if;

  if current_status = 'upcoming' and p_status = 'active' then
    today_manila := to_char((transitioned_at at time zone 'Asia/Manila')::date, 'YYYY-MM-DD');
    if ev.event_date is distinct from today_manila then
      raise exception 'Events can only be started on their scheduled date (%).', ev.event_date;
    end if;
  end if;

  clean_reason := nullif(regexp_replace(coalesce(p_reason, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  if (p_status = 'cancelled' or current_status in ('completed', 'cancelled')) and clean_reason is null then
    raise exception 'Provide a reason to % this event.',
      case
        when p_status = 'cancelled' then 'cancel'
        when current_status = 'completed' then 'reopen'
        else 'restore'
      end;
  end if;
  if clean_reason is not null and length(clean_reason) > 1000 then
    raise exception 'Reason must be 1000 characters or fewer.';
  end if;

  update public.events
  set status = p_status
  where org_id = p_org and event_id = p_event_id
  returning * into updated;

  insert into public.audit_logs (user_id, org_id, action, details, created_at)
  values (
    actor,
    p_org,
    'transition_event',
    jsonb_build_object(
      'event_id', p_event_id,
      'actor', actor,
      'org_id', p_org,
      'old_status', current_status,
      'new_status', p_status,
      'reason', clean_reason,
      'timestamp', transitioned_at
    )::text,
    transitioned_at::text
  );

  return updated;
end $$;

revoke all on function public.transition_event(integer, text, text, text, text) from public, anon;
grant execute on function public.transition_event(integer, text, text, text, text) to authenticated;

revoke insert, update on public.events from public, anon, authenticated;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;

notify pgrst, 'reload schema';

commit;
