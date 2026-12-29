-- Apply after 043. Retain only counts, request fingerprint and row outcomes.
begin;
create table if not exists atenza_reviews.student_imports (
  org_id int not null, actor int not null, request uuid not null, filename text not null,
  created timestamptz not null default now(), fingerprint bytea not null, result jsonb not null,
  primary key(org_id,actor,request)
);
create index if not exists student_import_history on atenza_reviews.student_imports(org_id,created desc);
alter table atenza_reviews.student_imports enable row level security;
revoke all on atenza_reviews.student_imports from public,anon,authenticated;
revoke execute on function public.bulk_import_profiles(jsonb) from public,anon,authenticated;

create or replace function public.student_import(p_org int,p_actor int,p_action text,
  p_rows jsonb default '[]',p_file text default '',p_request uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  item record; r jsonb; sid text; outcome text; account public.users%rowtype;
  receipt atenza_reviews.student_imports%rowtype;
  digest bytea; outcomes text[]:='{}'; made int:=0; joined int:=0; skipped int:=0;
  result jsonb; committing boolean:=p_action='commit'; valid boolean;
begin
  if p_org is null or p_actor is null or p_actor is distinct from public.current_profile_id()
    or p_org is distinct from public.current_org_id() or public.current_is_admin() is not true
    or not exists(select from public.users where id=p_actor and is_active=1 and auth_user_id=auth.uid()::text)
    then raise exception 'Active administrator required'; end if;
  if committing then
    perform from public.organizations where id=p_org for update;
  end if;
  if not exists(select from public.organizations where id=p_org and is_active)
    or public.current_is_admin() is not true or p_org is distinct from public.current_org_id()
    then raise exception 'Organization or access changed'; end if;
  if p_action='history' then
    return (select coalesce(jsonb_agg(info order by stamp desc),'[]') from (
      select i.created stamp,jsonb_build_object('file',i.filename,'at',i.created,
        'actor',coalesce(nullif(concat_ws(' ',u.first_name,u.last_name),''),'Former administrator'),
        'counts',i.result-'statuses') info from atenza_reviews.student_imports i
        left join public.users u on u.id=i.actor where i.org_id=p_org order by i.created desc limit 50
    ) recent);
  end if;
  if p_action is null or p_action not in ('preview','commit') or jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_array_length(p_rows) not between 1 and 5000 or octet_length(p_rows::text)>10000000
     then raise exception 'Choose 1 to 5000 rows'; end if;
  if committing then
    if p_request is null or p_file is null or length(p_file)>255 or p_file !~* '\.(csv|xlsx)$'
      then raise exception 'File and request ID required'; end if;
    digest:=sha256(convert_to(jsonb_build_array(p_file,p_rows)::text,'UTF8'));
    select * into receipt from atenza_reviews.student_imports where org_id=p_org and actor=p_actor and request=p_request;
    if found then
      if receipt.fingerprint<>digest then raise exception 'Request changed. Preview again'; end if;
      return receipt.result;
    end if;
  end if;
  for item in select value, count(*) over(partition by value->>'student_id') copies
      from jsonb_array_elements(p_rows) with ordinality order by ordinality loop
    r:=item.value;
    sid:=r->>'student_id';
    valid:=sid ~ '^[0-9]{7}$' and r->>'year_level' in ('1st Year','2nd Year','3rd Year','4th Year')
      and not exists(select from unnest(array['first_name','last_name','section','gender']) k
        where coalesce(btrim(r->>k),'')='')
      and not exists(select from jsonb_each_text(r) x where length(x.value)>254 or x.value ~ '^[[:space:]]*[=+@-]')
      and (coalesce(r->>'email','')='' or r->>'email' ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
      and (coalesce(r->>'date_of_birth','')='' or case when r->>'date_of_birth' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and pg_input_is_valid(r->>'date_of_birth','date') then (r->>'date_of_birth')::date<=current_date else false end);
    if valid is not true or r->>'invalid'='true' then outcome:='invalid';
    elsif item.copies>1 then outcome:='duplicate';
    else
      select * into account from public.users where student_id=sid;
      if not found then outcome:='create';
      elsif exists(select from public.memberships where user_id=account.id and org_id=p_org) then outcome:='member';
      elsif account.is_active=1 and lower(account.first_name)=lower(r->>'first_name')
        and lower(account.last_name)=lower(r->>'last_name') and lower(account.email)=lower(r->>'email')
        and exists(select from auth.users a where a.id::text=account.auth_user_id
          and a.email_confirmed_at is not null and lower(a.email)=lower(account.email))
        then outcome:='link';
      else outcome:='unresolved'; end if;
    end if;
    if committing then
      if outcome='create' and r->>'decision'='create' then
        begin
          insert into public.users(student_id,last_name,first_name,middle_initial,section,year_level,gender,
            date_of_birth,email,contact,is_verified,is_active,is_admin,org_id)
          values(sid,btrim(r->>'last_name'),btrim(r->>'first_name'),nullif(r->>'middle_initial',''),
            upper(btrim(r->>'section')),r->>'year_level',r->>'gender',nullif(r->>'date_of_birth',''),
            nullif(r->>'email',''),nullif(r->>'contact',''),1,1,0,p_org);
          made:=made+1;
          outcome:='created';
        exception when unique_violation then outcome:='conflict'; end;
      elsif outcome='link' and r->>'decision'='link' then
        perform from public.users u join auth.users a on a.id::text=u.auth_user_id
          where u.id=account.id and u.is_active=1 and u.student_id=sid and u.first_name=account.first_name
          and u.last_name=account.last_name and u.email=account.email and lower(a.email)=lower(u.email)
          and a.email_confirmed_at is not null for share of u,a;
        if found then
          insert into public.memberships(org_id,user_id,is_admin) values(p_org,account.id,false) on conflict do nothing;
          if found then joined:=joined+1; outcome:='linked'; else outcome:='conflict'; end if;
        else outcome:='conflict'; end if;
      elsif r->>'decision' in ('create','link') then outcome:='conflict';
      elsif outcome in ('link','create') then outcome:='excluded'; end if;
    end if;
    outcomes:=array_append(outcomes,outcome);
  end loop;
  skipped:=cardinality(outcomes)-made-joined;
  result:=jsonb_build_object('created',made,'linked',joined,'skipped',skipped,'statuses',outcomes);
  if committing then
    insert into atenza_reviews.student_imports(org_id,actor,request,filename,fingerprint,result)
      values(p_org,p_actor,p_request,p_file,digest,result);
    insert into public.audit_logs(user_id,org_id,action,details) values(p_actor,p_org,'bulk_import',(result-'statuses')::text);
  end if;
  return result;
end $$;
revoke all on function public.student_import(int,int,text,jsonb,text,uuid) from public,anon;
grant execute on function public.student_import(int,int,text,jsonb,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
