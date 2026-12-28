-- Apply after 041. Keep the original station IDs, scan guard and pulse protocol.
begin;
alter table atenza_reviews.stations add column if not exists successor uuid;
create table if not exists atenza_reviews.station_incidents (
  id uuid primary key default gen_random_uuid(), org_id int not null, event_id text not null,
  station_id uuid, reporter int not null, kind text not null, description text not null,
  missing int check(missing>=0), immediate text, created timestamptz not null default now(),
  resolved timestamptz, resolved_by int, resolution text
);
create index if not exists station_incident_event on atenza_reviews.station_incidents(org_id,event_id,created);
alter table atenza_reviews.station_incidents enable row level security;
revoke all on atenza_reviews.station_incidents from public,anon,authenticated;

create or replace function public.station_control(p_org int,p_event text,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid int:=public.current_profile_id(); manager boolean:=public.current_is_admin() is true;
  monitor boolean; station uuid:=(p_data->>'id')::uuid; ev public.events%rowtype; labels text[];
  label_text text:=btrim(p_data->>'label'); note text:=btrim(coalesce(p_data->>'note',''));
  result jsonb:='{}'; reports jsonb; incidents jsonb; history jsonb;
  prior atenza_reviews.stations%rowtype; effective boolean; target int;
  next_id uuid:=(p_data->>'next')::uuid; outstanding int:=(p_data->>'pending')::int;
  kind text:=coalesce(p_data->>'kind','Other'); incident uuid:=(p_data->>'incident')::uuid;
  operation text:=p_action;
begin
  if auth.uid() is null or uid is null or p_org is distinct from public.current_org_id()
    or (p_data ? 'actor' and (p_data->>'actor')::int is distinct from uid)
    or public.is_member_of_org(uid,p_org) is not true
    or not exists (select from public.organizations where id=p_org and is_active)
    or not (manager or public.current_is_officer() is true)
    or not exists(select from public.users where id=uid and is_active=1 and auth_user_id=auth.uid()::text)
    then raise exception 'Officer required'; end if;
  if p_action not in ('list','dashboard') then
    perform pg_advisory_xact_lock(p_org,hashtext('station:'||p_event));
  end if;
  select * into strict ev from public.events where org_id=p_org and event_id=p_event;
  monitor:=manager or exists(select from public.officer_roles where user_id=uid and org_id=p_org and is_active=1 and role in ('Secretary','Deputy Secretary'));
  if p_action in ('list','dashboard') then
    select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'operator',concat_ws(' ',u.first_name,u.last_name),
      'operatorId',s.operator_id,'session',s.session_type,'pending',s.pending,'seen',s.seen,'started',s.started,
      'locked',s.closed is null and exists(select from atenza_reviews.stations t where t.org_id=p_org and t.event_id=p_event
        and t.operator_id=s.operator_id and t.closed is null and t.locked),
      'state',case when s.closed is not null then 'Closed' when s.seen>=now()-interval '30 seconds' then 'Connected'
        when s.seen>=now()-interval '90 seconds' then 'Delayed' else 'Unreachable' end) order by s.seen desc),'[]') into reports
      from atenza_reviews.stations s join public.users u on u.id=s.operator_id
      where s.org_id=p_org and s.event_id=p_event and (monitor or s.operator_id=uid);
    if p_action='list' then return reports; end if;
    if manager then
      select jsonb_agg(to_jsonb(i) order by i.created desc) into incidents from atenza_reviews.station_incidents i
        where i.org_id=p_org and i.event_id=p_event and i.resolved is null;
      select jsonb_agg(jsonb_build_object('action',l.action,'at',l.created_at,'actor',concat_ws(' ',u.first_name,u.last_name),
        'details',l.details::jsonb) order by l.id) into history
        from public.audit_logs l left join public.users u on u.id=l.user_id
        where l.org_id=p_org and l.action in ('station_register','station_close','station_switch','station_lock','station_unlock',
          'station_incident','station_resolve','station_configure')
          and case when pg_input_is_valid(l.details,'jsonb') then l.details::jsonb->>'event'=p_event else false end;
    end if;
    return jsonb_build_object('stations',reports,'names',ev.station_names,'manager',manager,'event',ev.event_name,
      'incidents',coalesce(incidents,'[]'),'history',coalesce(history,'[]'),'at',clock_timestamp());
  end if;

  select * into prior from atenza_reviews.stations where id=station and org_id=p_org and event_id=p_event;
  -- operator_lock_active: an operator is locked on every session, including newly registered devices.
  target:=case when p_action in ('lock','unlock') then prior.operator_id else uid end;
  effective:=exists(select from atenza_reviews.stations where org_id=p_org and event_id=p_event
    and operator_id=target and locked and closed is null);
  if p_action='configure' and manager then
    labels:=array(select regexp_replace(value,'^[[:space:]]+|[[:space:]]+$','','g') from jsonb_array_elements_text(p_data->'names'));
    if cardinality(labels) not between 1 and 50 or exists(select from unnest(labels) x where x is null or length(x) not between 1 and 60)
      or (select count(distinct lower(x)) from unnest(labels) x)<>cardinality(labels)
      then raise exception 'Invalid station names'; end if;
    if p_data ? 'expected' and p_data->'expected' is distinct from to_jsonb(ev.station_names) then raise exception 'Configuration changed'; end if;
    if exists(select from atenza_reviews.stations where org_id=p_org and event_id=p_event and closed is null and not(label=any(labels)))
      then raise exception 'Close active stations first'; end if;
    update public.events set station_names=labels where event_id=p_event and org_id=p_org;
  elsif p_action in ('pulse','switch','close') then
    if station is null or outstanding<0 then raise exception 'Invalid station report'; end if;
    if p_action in ('close','switch') then
      if prior.operator_id is distinct from uid then raise exception 'Station unavailable'; end if;
      if prior.closed is not null then
        if (p_action='close' and prior.successor is null) or (p_action='switch' and prior.successor=next_id) then
          return jsonb_build_object('locked',effective,'names',ev.station_names);
        end if;
        raise exception 'Station unavailable';
      end if;
      if effective then raise exception 'Operator locked'; end if;
      if (outstanding is null or outstanding>0) and (p_data->>'confirmed')::boolean is not true then raise exception 'Confirm pending scans'; end if;
      if p_action='switch' and (next_id is null or prior.label=label_text) then raise exception 'Invalid destination'; end if;
    end if;
    if p_action<>'close' and (label_text is null or not(label_text=any(ev.station_names)) or ev.status in ('completed','cancelled')
      or coalesce(p_data->>'session','') not in ('am_in','am_out','pm_in','pm_out')) then raise exception 'Station unavailable'; end if;
    if p_action in ('switch','close') then
      update atenza_reviews.stations set closed=now(),pending=outstanding,
        successor=case when p_action='switch' then next_id end where id=station;
    end if;
    if p_action='pulse' and prior.id is not null then
      if prior.closed is not null or prior.operator_id<>uid or prior.label<>label_text then raise exception 'Station unavailable'; end if;
      update atenza_reviews.stations set seen=clock_timestamp(),pending=outstanding,session_type=p_data->>'session' where id=station;
    elsif p_action<>'close' then
      insert into atenza_reviews.stations(id,org_id,event_id,operator_id,label,pending,session_type,locked)
        values(case when p_action='switch' then next_id else station end,p_org,p_event,uid,label_text,outstanding,p_data->>'session',effective);
      if p_action='pulse' then operation:='register'; end if;
    end if;
    result:=jsonb_build_object('locked',effective,'names',ev.station_names);
    if operation='pulse' then return result; end if;
  elsif p_action in ('lock','unlock') and manager and length(note) between 3 and 500 then
    if prior.id is null or prior.closed is not null or effective=(p_action='lock') then raise exception 'Station changed'; end if;
    update atenza_reviews.stations set locked=(p_action='lock') where org_id=p_org and event_id=p_event and operator_id=target and closed is null;
  elsif p_action='incident' and length(note) between 3 and 1000 then
    if station is not null and (prior.id is null or (not monitor and prior.operator_id<>uid)) then raise exception 'Station unavailable'; end if;
    if kind not in ('Lost device','Damaged device','Connectivity','Synchronization','Other') or length(p_data->>'immediate')>500 then raise exception 'Invalid incident'; end if;
    insert into atenza_reviews.station_incidents(org_id,event_id,station_id,reporter,kind,description,missing,immediate)
      values(p_org,p_event,station,uid,kind,note,(p_data->>'missing')::int,p_data->>'immediate') returning id into incident;
    insert into public.notifications(user_id,org_id,type,title,message,link)
      select m.user_id,p_org,'attendance','Station incident',ev.event_name||' · '||kind,'/events/'||p_event
        from public.memberships m where m.org_id=p_org and m.is_admin and m.status='active';
  elsif p_action='resolve' and manager and length(note) between 3 and 1000 then
    update atenza_reviews.station_incidents set resolved=now(),resolved_by=uid,resolution=note
      where id=incident and org_id=p_org and event_id=p_event and resolved is null returning station_id into station;
    if not found then raise exception 'Incident changed'; end if;
  else raise exception 'Action unavailable'; end if;
  insert into public.audit_logs(user_id,org_id,action,details) values(uid,p_org,'station_'||operation,
    jsonb_strip_nulls(jsonb_build_object('station',station,'event',p_event,'reason',nullif(note,''),'names',labels,
      'label',coalesce(label_text,prior.label),'next',next_id,'incident',incident,'operator',target))::text);
  return result;
end $$;
revoke all on function public.station_control(int,text,text,jsonb) from public,anon;
grant execute on function public.station_control(int,text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
