-- Apply after 045. Auth admin creation can attach app metadata after INSERT.
-- Recovery is an explicit owner operation. Never infer an identity from email alone.
begin;
create or replace function atenza_reviews.link_reserved_admin(
  p_request uuid, p_identity uuid, p_recovery boolean default true
) returns integer language plpgsql security definer set search_path='' as $$
declare
  address text;
  r atenza_reviews.admin_requests%rowtype;
  account int;
begin
  select email into strict address from auth.users
    where id=p_identity and raw_app_meta_data->>'atenza_admin_request'=p_request::text
      and (p_recovery is false or email_confirmed_at is not null)
    for share;
  if exists(select from public.users where auth_user_id=p_identity::text) then
    raise exception 'Identity already linked';
  end if;
  select * into strict r from atenza_reviews.admin_requests where request=p_request;
  perform from public.organizations where id=r.org_id and is_active for update;
  if not found then raise exception 'Organization unavailable'; end if;
  select * into strict r from atenza_reviews.admin_requests where request=p_request and not cancelled
    and profile is null and lower(email)=lower(address) for update;
  perform from public.users where id=r.actor and is_super_admin and is_active=1 for share;
  if not found then raise exception 'Authorization changed'; end if;
  insert into public.users(student_id,first_name,last_name,middle_initial,section,year_level,gender,email,
    is_verified,is_active,is_admin,auth_user_id,org_id)
    values(r.login,r.person->>'first',r.person->>'last',nullif(r.person->>'middle',''),'N/A','N/A','N/A',address,
      1,1,1,p_identity::text,r.org_id) returning id into account;
  if not exists(select from public.memberships where user_id=account and org_id=r.org_id and is_admin and status='active')
    then raise exception 'Membership unavailable'; end if;
  update atenza_reviews.admin_requests set profile=account where request=r.request;
  insert into public.audit_logs(user_id,org_id,action,details) values(r.actor,r.org_id,'org_provision',r.login);
  return account;
end $$;
revoke all on function atenza_reviews.link_reserved_admin(uuid,uuid,boolean)
  from public,anon,authenticated,service_role;

create or replace function atenza_reviews.finish_org_admin() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  token text:=new.raw_app_meta_data->>'atenza_admin_request';
begin
  if token is null then return new; end if;
  if tg_op='UPDATE' and old.raw_app_meta_data->>'atenza_admin_request' is not distinct from token then
    return new;
  end if;
  perform atenza_reviews.link_reserved_admin(token::uuid,new.id,false);
  return new;
end $$;

drop trigger if exists atenza_finish_org_admin on auth.users;
create trigger atenza_finish_org_admin
  after insert or update of raw_app_meta_data on auth.users
  for each row execute function atenza_reviews.finish_org_admin();
notify pgrst,'reload schema';
commit;
