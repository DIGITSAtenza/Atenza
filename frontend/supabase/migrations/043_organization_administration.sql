-- Apply after 042, before deploying the matching Worker and console.
begin;
create table if not exists atenza_reviews.admin_requests (
  request uuid primary key, org_id int not null, actor int not null, login text unique not null,
  email text not null, person jsonb not null, profile int, cancelled boolean not null default false,
  created timestamptz not null default now()
);
alter table atenza_reviews.admin_requests enable row level security;
revoke all on atenza_reviews.admin_requests from public, anon, authenticated;
create index if not exists admin_requests_open on atenza_reviews.admin_requests(org_id)
  where profile is null and not cancelled;

-- Serialize membership changes with activation, account removal and provisioning.
create or replace function atenza_reviews.guard_membership() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  oid int:=case when tg_op='DELETE' then old.org_id else new.org_id end;
  active boolean;
begin
  if tg_op='UPDATE' and (old.org_id,old.user_id) is distinct from (new.org_id,new.user_id)
    then raise exception 'Membership identity cannot change'; end if;
  select is_active into active from public.organizations where id=oid for update;
  if active is not true then raise exception 'Activate the organization first'; end if;
  if tg_op<>'DELETE' and new.is_admin and new.status='active' then return new; end if;
  if not exists(select from public.memberships m join public.users u on u.id=m.user_id
    where m.org_id=oid and m.status='active' and m.is_admin and u.is_active=1
      and (tg_op='INSERT' or m.user_id<>old.user_id)) then
    if tg_op<>'INSERT' and old.is_admin and old.status='active' then raise exception 'Cannot remove the last administrator'; end if;
    if tg_op<>'DELETE' and new.status='active' then raise exception 'Add an active administrator first'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists check_org_membership on public.memberships;
create trigger check_org_membership before insert or update or delete on public.memberships
for each row execute function atenza_reviews.guard_membership();

create or replace function atenza_reviews.guard_admin_profile() returns trigger
language plpgsql security definer set search_path='' as $$
declare target int;
begin
  if tg_op='UPDATE' and new.is_active=1 then return new; end if;
  if old.is_active=1 then
    for target in select org_id from public.memberships where user_id=old.id and is_admin and status='active' order by org_id loop
      perform from public.organizations where id=target for update;
      if not exists(select from public.memberships m join public.users u on u.id=m.user_id
        where m.org_id=target and m.user_id<>old.id and m.status='active' and m.is_admin and u.is_active=1)
        then raise exception 'Cannot deactivate the last administrator'; end if;
    end loop;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists check_org_admin_profile on public.users;
create trigger check_org_admin_profile before update of is_active or delete on public.users
for each row execute function atenza_reviews.guard_admin_profile();

-- Keep writes behind the audited command boundary.
revoke insert,update,delete on public.memberships,public.organizations from public,anon,authenticated;
revoke execute on function public.add_org_member(int,text,boolean),public.remove_org_member(int,int),
  public.set_membership_admin(int,int,boolean),public.set_organization_active(int,boolean) from public,anon,authenticated;

create or replace function public.organization_admin(p_org int,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id int:=public.current_profile_id();
  platform boolean:=public.current_is_super_admin() is true;
  target int:=(p_data->>'user')::int;
  reason text:=btrim(coalesce(p_data->>'reason',''));
  enabled boolean;
  prior boolean;
  result jsonb;
begin
  if not exists(select from public.users where id=actor_id and is_active=1 and auth_user_id=auth.uid()::text)
    then raise exception 'Active account required'; end if;
  if p_action='read' and platform then
    select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'slug',o.slug,'is_active',o.is_active,
      'events',(select count(*) from public.events where org_id=o.id),
      'members',m.total,'admins',m.admins,'people',m.people,
      'pending',coalesce((select jsonb_agg(jsonb_build_object('request',r.request,'login',r.login,'created',r.created))
        from atenza_reviews.admin_requests r where r.org_id=o.id and r.profile is null and not r.cancelled),'[]'),
      'history',case when p_org is not null then coalesce((select jsonb_agg(jsonb_build_object(
        'actor',coalesce(nullif(concat_ws(' ',u.first_name,u.last_name),''),'Former administrator'),
        'action',l.action,'details',l.details,'at',l.created_at) order by l.id)
        from public.audit_logs l left join public.users u on u.id=l.user_id where l.org_id=o.id
        and l.action in ('create_organization','set_organization_active','add_org_member','remove_org_member',
        'set_membership_admin','org_add','org_promote','org_demote','org_remove','org_activate','org_deactivate',
        'org_cancel','org_provision','org_reserve')),'[]') else '[]' end) order by o.name)
    into result from public.organizations o cross join lateral (
      select count(*) filter(where a.status='active' and u.is_active=1) total,
        count(*) filter(where a.status='active' and a.is_admin and u.is_active=1) admins,
        coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'is_admin',a.is_admin,'status',a.status,
          'users',jsonb_build_object('student_id',u.student_id,'first_name',u.first_name,'last_name',u.last_name,
            'section',u.section,'year_level',u.year_level,'is_active',u.is_active)) order by a.user_id)
          filter(where p_org is not null),'[]') people
      from public.memberships a join public.users u on u.id=a.user_id where a.org_id=o.id
    ) m where p_org is null or o.id=p_org;
    return coalesce(result,'[]');
  end if;
  if p_action='create' and platform then return public.create_organization(p_data->>'name',p_data->>'slug'); end if;
  select is_active into strict enabled from public.organizations where id=p_org for update;
  if not platform and not (p_action in ('add','remove','promote','demote') and public.current_is_admin() is true
    and p_org is not distinct from public.current_org_id()) then raise exception 'Not authorized'; end if;
  if p_action in ('remove','demote','deactivate','cancel') and length(reason) not between 3 and 500
    then raise exception 'Give a reason (3 to 500 characters)'; end if;
  if p_action in ('activate','deactivate') then
    if enabled=(p_action='activate') then raise exception 'Organization changed. Refresh first'; end if;
    update public.organizations set is_active=not enabled where id=p_org;
  elsif not enabled then raise exception 'Activate the organization first';
  elsif p_action='cancel' then
    update atenza_reviews.admin_requests set cancelled=true where request=(p_data->>'request')::uuid
      and org_id=p_org and profile is null and not cancelled;
    if not found then raise exception 'Request changed. Refresh first'; end if;
  elsif p_action='add' then
    select id into target from public.users where student_id=btrim(p_data->>'student') and is_active=1 for update;
    if not found then raise exception 'Active account not found'; end if;
    if exists(select from public.memberships where org_id=p_org and user_id=target)
      then raise exception 'Already a member. Use the member actions to change privileges'; end if;
    insert into public.memberships(org_id,user_id,is_admin) values(p_org,target,coalesce((p_data->>'admin')::boolean,false));
  elsif p_action in ('remove','promote','demote') then
    select is_admin into prior from public.memberships where org_id=p_org and user_id=target and status='active' for update;
    if not found or prior is distinct from (p_data->>'expected')::boolean then raise exception 'Membership changed. Refresh first'; end if;
    if p_action='remove' then delete from public.memberships where org_id=p_org and user_id=target;
    else
      if prior=(p_action='promote') then raise exception 'Role already assigned'; end if;
      perform from public.users where id=target and is_active=1 for update;
      if not found then raise exception 'Active account required'; end if;
      update public.memberships set is_admin=(p_action='promote') where org_id=p_org and user_id=target;
    end if;
  else raise exception 'Unknown action'; end if;
  insert into public.audit_logs(user_id,org_id,action,details) values(actor_id,p_org,'org_'||p_action,
    concat_ws(' · ',case when target is not null then 'Profile '||target end,
    case when p_action='add' then case when (p_data->>'admin')::boolean then 'Administrator' else 'Member' end end,
    case when p_action='cancel' then p_data->>'request' end,nullif(reason,'')));
  return '{"ok":true}';
end $$;
revoke all on function public.organization_admin(int,text,jsonb) from public,anon;
grant execute on function public.organization_admin(int,text,jsonb) to authenticated;

-- Reserve one immutable login per request. Only the Worker can supply the verified Auth subject.
create or replace function public.reserve_org_admin(p_auth uuid,p_org int,p_request uuid,p_person jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id int;
  r atenza_reviews.admin_requests%rowtype;
  serial_no bigint;
  login_id text;
begin
  select id into strict actor_id from public.users where auth_user_id=p_auth::text and is_super_admin and is_active=1;
  perform from public.organizations where id=p_org and is_active for update;
  if not found then raise exception 'Active organization required'; end if;
  perform pg_advisory_xact_lock(43001,0);
  select * into r from atenza_reviews.admin_requests where request=p_request;
  if found then
    if r.org_id<>p_org or r.actor<>actor_id or r.person is distinct from p_person or r.cancelled
      then raise exception 'Request changed or cancelled'; end if;
  else
    select coalesce(max(substr(code,6)::bigint),0)+1 into serial_no from
      (select student_id as code from public.users union all select login from atenza_reviews.admin_requests) ids
      where code ~ '^ADMIN[0-9]{1,15}$';
    login_id:='ADMIN'||lpad(serial_no::text,greatest(3,length(serial_no::text)),'0');
    insert into atenza_reviews.admin_requests(request,org_id,actor,login,email,person)
      values(p_request,p_org,actor_id,login_id,coalesce(nullif(p_person->>'email',''),lower(login_id)||'@digits.edu.ph'),p_person)
      returning * into r;
    insert into public.audit_logs(user_id,org_id,action,details) values(actor_id,p_org,'org_reserve',login_id);
  end if;
  return jsonb_build_object('student_id',r.login,'email',r.email,'user_id',r.profile);
end $$;
revoke all on function public.reserve_org_admin(uuid,int,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_org_admin(uuid,int,uuid,jsonb) to service_role;

-- Auth inserts, the profile and trg_users_membership commit or roll back together.
-- Only server-managed app metadata opts in. Ordinary signups take the fast path.
create or replace function atenza_reviews.finish_org_admin() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  token text:=to_jsonb(new)->'raw_app_meta_data'->>'atenza_admin_request';
  r atenza_reviews.admin_requests%rowtype;
  account int;
begin
  if token is null then return new; end if;
  select * into strict r from atenza_reviews.admin_requests where request=token::uuid;
  perform from public.organizations where id=r.org_id and is_active for update;
  if not found then raise exception 'Organization unavailable'; end if;
  select * into strict r from atenza_reviews.admin_requests where request=token::uuid and not cancelled
    and profile is null and lower(email)=lower(new.email) for update;
  perform from public.users where id=r.actor and is_super_admin and is_active=1 for share;
  if not found then raise exception 'Authorization changed'; end if;
  insert into public.users(student_id,first_name,last_name,middle_initial,section,year_level,gender,email,
    is_verified,is_active,is_admin,auth_user_id,org_id)
    values(r.login,r.person->>'first',r.person->>'last',nullif(r.person->>'middle',''),'N/A','N/A','N/A',new.email,
      1,1,1,new.id::text,r.org_id) returning id into account;
  if not exists(select from public.memberships where user_id=account and org_id=r.org_id and is_admin and status='active')
    then raise exception 'Membership unavailable'; end if;
  update atenza_reviews.admin_requests set profile=account where request=r.request;
  insert into public.audit_logs(user_id,org_id,action,details) values(r.actor,r.org_id,'org_provision',r.login);
  return new;
end $$;
drop trigger if exists atenza_finish_org_admin on auth.users;
create trigger atenza_finish_org_admin after insert on auth.users for each row execute function atenza_reviews.finish_org_admin();
commit;
