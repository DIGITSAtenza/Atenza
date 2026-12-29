-- Both OAuth and password sessions use the same server-verified identity.
begin;
create table if not exists atenza_private.onboarding_attempts (
  actor uuid not null, attempted timestamptz not null default clock_timestamp(),
  outcome text not null check(outcome in ('verify','details','blocked','created','linked','existing','invalid'))
);
create index if not exists onboarding_recent on atenza_private.onboarding_attempts(actor,attempted);
alter table atenza_private.onboarding_attempts enable row level security;
revoke all on atenza_private.onboarding_attempts from public,anon,authenticated;
revoke execute on function public.register_student(text,jsonb), public.claim_profile(text,text),
  public.link_google_identity(text,text), atenza_private.register_student(text,jsonb,text)
  from public,anon,authenticated;

create or replace function public.student_onboarding(p_student_id text,p_details jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  caller uuid:=auth.uid();
  mail text;
  confirmed timestamptz;
  sid text:=btrim(p_student_id);
  candidate public.users%rowtype;
  target integer;
  org integer;
  outcome text:='blocked';
  yr text:=p_details->>'year_level';
begin
  if caller is null then raise exception 'Sign in required'; end if;
  perform pg_advisory_xact_lock(47001,hashtext(caller::text));
  if (select count(*) from atenza_private.onboarding_attempts a where a.actor=caller
    and attempted>clock_timestamp()-interval '10 minutes' and a.outcome in ('verify','details','blocked','invalid'))>=10
    then return jsonb_build_object('status','limited'); end if;
  select lower(email),email_confirmed_at into mail,confirmed from auth.users where id=caller for share;
  if nullif(mail,'') is null or confirmed is null then outcome:='verify';
  elsif sid is null or sid !~ '^[0-9]{7}$' then outcome:='invalid';
  else
    perform pg_advisory_xact_lock(47002,hashtext(sid));
    select * into candidate from public.users where auth_user_id=caller::text for update;
    if found then
      if candidate.student_id=sid and candidate.is_active=1 and candidate.is_verified=1
        and exists(select from public.memberships m join public.organizations o on o.id=m.org_id
          where m.user_id=candidate.id and m.org_id=candidate.org_id and m.status='active' and o.is_active)
      then
        target:=candidate.id; org:=candidate.org_id; outcome:='existing';
      end if;
    else
      select * into candidate from public.users where student_id=sid for update;
      if found and candidate.auth_user_id is null and candidate.is_active=1
        and candidate.is_admin=0 and candidate.is_super_admin is false and lower(candidate.email)=mail
        and exists(select from public.memberships m join public.organizations o on o.id=m.org_id
          where m.user_id=candidate.id and m.org_id=candidate.org_id and m.status='active' and o.is_active for share)
        and not exists(select from public.memberships where user_id=candidate.id and is_admin)
        and not exists(select from public.officer_roles where user_id=candidate.id and is_active=1)
      then
        update public.users set auth_user_id=caller::text,is_verified=1,email_verified_at=confirmed::text,
          updated_at=now()::text where id=candidate.id returning id,org_id into target,org;
        outcome:='linked';
      elsif p_details is null then
        -- Do not distinguish an unknown ID from a protected or mismatched record.
        outcome:='details';
      elsif jsonb_typeof(p_details)<>'object' or exists(select from unnest(array['last_name','first_name','section','gender','year_level']) k
        where nullif(btrim(p_details->>k),'') is null or jsonb_typeof(p_details->k)<>'string')
        or yr not in ('1st Year','2nd Year','3rd Year','4th Year')
        or p_details->>'section' !~ ('^AI'||left(yr,1)||'[1-5]$')
        or p_details->>'gender' not in ('Male','Female','Prefer not to say')
        or length(coalesce(p_details->>'middle_initial',''))>1
        or exists(select from jsonb_each_text(p_details) x where length(x.value)>120)
      then outcome:='invalid';
      elsif candidate.id is null then
        begin
          org:=public.default_org_id();
          insert into public.users(student_id,first_name,last_name,middle_initial,section,year_level,gender,contact,
            email,auth_user_id,org_id,is_verified,email_verified_at,is_active,is_admin,is_super_admin)
          values(sid,btrim(p_details->>'first_name'),btrim(p_details->>'last_name'),upper(p_details->>'middle_initial'),
            p_details->>'section',yr,p_details->>'gender',p_details->>'contact',mail,caller::text,org,1,confirmed::text,1,0,false)
            returning id into target;
          outcome:='created';
        exception when unique_violation or raise_exception then
          outcome:='blocked';target:=null;
        end;
      end if;
    end if;
  end if;
  insert into atenza_private.onboarding_attempts(actor,outcome) values(caller,outcome);
  if target is null then return jsonb_build_object('status',outcome); end if;
  if outcome<>'existing' then
    insert into public.audit_logs(user_id,org_id,action,details) values(target,org,'student_'||outcome,'Self-service onboarding');
  end if;
  return jsonb_build_object('status',outcome,'user_id',target,'org_id',org);
end $$;
-- Supabase may grant service_role EXECUTE directly through default privileges.
revoke all on function public.student_onboarding(text,jsonb) from public,anon,service_role;
grant execute on function public.student_onboarding(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
