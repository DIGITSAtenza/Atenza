-- Validate new events at the RPC boundary. Keep the 016b signature and grants.
begin;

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
  if public.can_create_events() is not true or actor is null or tenant is null then
    raise exception 'Not authorized to create events';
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
    actor, p_status, tenant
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

commit;
