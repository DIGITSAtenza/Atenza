begin;

-- Preserve existing grants while aligning membership changes with the platform console.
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
  if not platform then raise exception 'Not authorized'; end if;
  if p_action='read' then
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

-- Only a complete Philippine mobile number in the contact field may start with +.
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
      and not exists(select from jsonb_each_text(r) x where length(x.value)>254 or
        (x.value ~ '^[[:space:]]*[=+@-]' and not (x.key='contact' and x.value ~ '^[+]639[0-9]{9}$')))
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

notify pgrst,'reload schema';
commit;
