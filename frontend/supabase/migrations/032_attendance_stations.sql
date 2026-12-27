begin;
alter table public.events add column if not exists station_names text[] not null default array['Main'];
create table if not exists atenza_reviews.stations(
  id uuid primary key, org_id int not null, event_id text not null, operator_id int not null,
  label text not null, started timestamptz not null default now(), seen timestamptz not null default now(),
  closed timestamptz, locked boolean not null default false, pending int, session_type text not null
);
create index if not exists station_event on atenza_reviews.stations(org_id,event_id,seen desc);
alter table atenza_reviews.stations enable row level security;
revoke all on atenza_reviews.stations from public,anon,authenticated;
create or replace function public.station_control(p_org int,p_event text,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid int:=public.current_profile_id(); manager boolean:=public.current_is_admin() is true;
  monitor boolean; station uuid:=(p_data->>'id')::uuid; ev public.events%rowtype; labels text[];
  label_text text:=btrim(p_data->>'label'); note text:=btrim(p_data->>'note'); result jsonb;
begin
  if auth.uid() is null or uid is null or p_org is distinct from public.current_org_id()
    or public.is_member_of_org(uid,p_org) is not true or not (manager or public.current_is_officer() is true)
    or not exists(select from public.users where id=uid and is_active=1 and auth_user_id=auth.uid()::text)
    then raise exception 'Officer required'; end if;
  select * into strict ev from public.events where org_id=p_org and event_id=p_event;
  monitor:=manager or exists(select from public.officer_roles where user_id=uid and org_id=p_org and is_active=1 and role in ('Secretary','Deputy Secretary'));
  if p_action='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'operator',concat_ws(' ',u.first_name,u.last_name),
      'session',s.session_type,'pending',s.pending,'seen',s.seen,'started',s.started,'locked',s.locked,
      'state',case when s.closed is not null then 'Closed' when s.seen>=now()-interval '30 seconds' then 'Connected'
        when s.seen>=now()-interval '90 seconds' then 'Delayed' else 'Unreachable' end) order by s.seen desc),'[]') into result
      from atenza_reviews.stations s join public.users u on u.id=s.operator_id
      where s.org_id=p_org and s.event_id=p_event and (monitor or s.operator_id=uid);
    return result;
  elsif p_action='configure' and manager then
    labels:=array(select distinct btrim(value) from jsonb_array_elements_text(p_data->'names'));
    if cardinality(labels) not between 1 and 50 or exists(select from unnest(labels) x where x is null or length(x) not between 1 and 60)
      then raise exception 'Invalid station names'; end if;
    update public.events set station_names=labels where event_id=p_event and org_id=p_org;
  elsif p_action='pulse' then
    if not exists(select from atenza_reviews.stations where id=station) and (not (label_text=any(ev.station_names)) or ev.status in ('completed','cancelled')) then
      raise exception 'Station unavailable'; end if;
    insert into atenza_reviews.stations as s(id,org_id,event_id,operator_id,label,pending,session_type)
      values(station,p_org,p_event,uid,label_text,(p_data->>'pending')::int,p_data->>'session')
      on conflict(id) do update set seen=now(),pending=excluded.pending,session_type=excluded.session_type
      where s.org_id=p_org and s.event_id=p_event and s.operator_id=uid and s.closed is null and s.label=excluded.label
      returning jsonb_build_object('locked',s.locked or ev.status in ('completed','cancelled')) into result;
    if result is null then raise exception 'Station unavailable'; end if;
    return result;
  elsif p_action in ('lock','unlock') and manager and length(note) between 3 and 500 then
    update atenza_reviews.stations set locked=(p_action='lock') where org_id=p_org and event_id=p_event and id=station and closed is null;
    if not found then raise exception 'Station unavailable'; end if;
  elsif p_action='close' then
    update atenza_reviews.stations set closed=now(),pending=(p_data->>'pending')::int where org_id=p_org and event_id=p_event and id=station and operator_id=uid and closed is null;
    if not found then raise exception 'Station unavailable'; end if;
  elsif p_action='incident' and length(note) between 3 and 1000 then
    insert into public.notifications(user_id,org_id,type,title,message,link)
      select m.user_id,p_org,'attendance','Station incident',ev.event_name||' · '||note,'/events/'||p_event
        from public.memberships m where m.org_id=p_org and m.is_admin and m.status='active';
  else raise exception 'Action unavailable'; end if;
  insert into public.audit_logs(user_id,org_id,action,details) values(uid,p_org,'station_'||p_action,
    jsonb_build_object('station',station,'event',p_event,'reason',note,'names',labels)::text);
  return '{}'::jsonb;
end $$;
revoke all on function public.station_control(int,text,text,jsonb) from public,anon;
grant execute on function public.station_control(int,text,text,jsonb) to authenticated;
commit;
