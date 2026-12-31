-- Security and permissions hardening. Apply after migration 053.
-- 1. Require active membership and active organization in session/role helpers.
-- 2. Deactivate org officer_roles when removing a membership in organization_admin.
-- 3. Protect platform super-admins, org admins, and multi-org accounts in user
--    deactivation, deletion, and direct profile update policies.
-- 4. Restrict Class/Year Representatives on attendance, summaries, and duplicate
--    scan reviews; align can_manage_sanctions() with sanction_access().
-- 5. Enforce the 12-role allowlist and block non-org-admin self-escalation in
--    assign_officer; harden remove_officer, audit_logs_select, list_organizations,
--    and schema grants.
begin;

-- 1. Active-membership & active-organization scoped context and role helpers.
create or replace function public.current_org_id()
  returns integer language sql stable security definer set search_path = '' as $$
    select u.org_id
    from public.users u
    join public.memberships m
      on m.user_id = u.id and m.org_id = u.org_id and m.status = 'active'
    join public.organizations o
      on o.id = u.org_id and o.is_active
    where u.auth_user_id = auth.uid()::text
      and u.is_active = 1
    limit 1;
$$;

create or replace function public.is_member_of(p_org_id integer)
  returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
      select 1
      from public.users u
      join public.memberships m
        on m.user_id = u.id and m.org_id = p_org_id and m.status = 'active'
      join public.organizations o
        on o.id = p_org_id and o.is_active
      where u.auth_user_id = auth.uid()::text
        and u.is_active = 1
    );
$$;

create or replace function public.current_is_admin()
  returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
      select 1
      from public.users u
      join public.memberships m
        on m.user_id = u.id and m.org_id = u.org_id and m.status = 'active'
      join public.organizations o
        on o.id = u.org_id and o.is_active
      where u.auth_user_id = auth.uid()::text
        and u.is_active = 1
        and (
          u.is_super_admin
          or m.is_admin
          or exists (
            select 1
            from public.officer_roles r
            where r.user_id = u.id
              and r.org_id = u.org_id
              and r.is_active = 1
              and r.role in ('President', 'Vice President', 'PIO', 'Deputy PIO')
          )
        )
    );
$$;

create or replace function public.current_is_officer()
  returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
      select 1
      from public.users u
      join public.memberships m
        on m.user_id = u.id and m.org_id = u.org_id and m.status = 'active'
      join public.organizations o
        on o.id = u.org_id and o.is_active
      join public.officer_roles r
        on r.user_id = u.id and r.org_id = u.org_id and r.is_active = 1
      where u.auth_user_id = auth.uid()::text
        and u.is_active = 1
    );
$$;

create or replace function public.current_is_management_officer()
  returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
      select 1
      from public.users u
      join public.memberships m
        on m.user_id = u.id and m.org_id = u.org_id and m.status = 'active'
      join public.organizations o
        on o.id = u.org_id and o.is_active
      join public.officer_roles r
        on r.user_id = u.id and r.org_id = u.org_id and r.is_active = 1
      where u.auth_user_id = auth.uid()::text
        and u.is_active = 1
        and r.role in (
          'President', 'Vice President', 'PIO', 'Deputy PIO',
          'Secretary', 'Deputy Secretary',
          'Treasurer', 'Deputy Treasurer',
          'Auditor', 'Deputy Auditor'
        )
    );
$$;

create or replace function public.can_create_events()
  returns boolean language sql stable security definer set search_path = '' as $$
    select public.current_is_admin();
$$;

create or replace function public.can_manage_sanctions()
  returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
      select 1
      from public.users u
      join public.memberships m
        on m.user_id = u.id and m.org_id = u.org_id and m.status = 'active'
      join public.organizations o
        on o.id = u.org_id and o.is_active
      where u.auth_user_id = auth.uid()::text
        and u.is_active = 1
        and (
          u.is_super_admin
          or m.is_admin
          or exists (
            select 1
            from public.officer_roles r
            where r.user_id = u.id
              and r.org_id = u.org_id
              and r.is_active = 1
              and r.role in ('President', 'Treasurer', 'Deputy Treasurer', 'Auditor', 'Deputy Auditor')
          )
        )
    );
$$;

-- 2. Deactivate org officer_roles when removing a membership.
create or replace function public.organization_admin(p_org int, p_action text, p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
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
    if p_action='remove' then
      update public.officer_roles set is_active=0 where org_id=p_org and user_id=target and is_active=1;
      delete from public.memberships where org_id=p_org and user_id=target;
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

-- 3. Protect super-admins, org admins, and multi-org accounts in admin user operations.
create or replace function public.set_user_active(p_user_id integer, p_active boolean)
  returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_profile_id        int := public.current_profile_id();
  v_org               int := public.current_org_id();
  v_caller_super      boolean := public.current_is_super_admin();
  v_caller_org_admin  boolean := false;
  v_target_super      boolean := false;
  v_target_org_admin  boolean := false;
begin
  if not public.current_is_admin() or v_org is null then
    raise exception 'Admin only';
  end if;
  if not public.is_member_of_org(p_user_id, v_org) then
    raise exception 'User not found';
  end if;
  if p_user_id = v_profile_id and not p_active then
    raise exception 'Cannot deactivate your own account';
  end if;

  select coalesce(is_super_admin, false) into v_target_super
  from public.users where id = p_user_id;
  if not found then
    raise exception 'User not found';
  end if;

  if v_target_super and not v_caller_super then
    raise exception 'Cannot modify platform administrator';
  end if;

  select coalesce(m.is_admin, false) into v_caller_org_admin
  from public.memberships m
  where m.user_id = v_profile_id and m.org_id = v_org and m.status = 'active';

  select coalesce(m.is_admin, false) into v_target_org_admin
  from public.memberships m
  where m.user_id = p_user_id and m.org_id = v_org and m.status = 'active';

  if v_target_org_admin and not (v_caller_super or v_caller_org_admin) then
    raise exception 'Organization administrator required to modify another administrator';
  end if;

  if not p_active and not v_caller_super and exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id and m.org_id <> v_org
  ) then
    raise exception 'User belongs to another organization. Remove their membership instead.';
  end if;

  if not p_active and v_target_org_admin then
    if (select count(*) from public.memberships m
        join public.users u on u.id = m.user_id
        where m.org_id = v_org and m.is_admin and m.status = 'active' and u.is_active = 1) <= 1 then
      raise exception 'Cannot deactivate the last admin';
    end if;
  end if;

  update public.users
    set is_active = case when p_active then 1 else 0 end,
        updated_at = now()::text
    where id = p_user_id;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'set_user_active', 'user_id=' || p_user_id || ' active=' || p_active, v_org);
  return true;
end; $$;

create or replace function public.verify_user(p_user_id integer)
  returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
begin
  if not public.current_is_admin() or v_org is null then
    raise exception 'Admin only';
  end if;
  if not public.is_member_of_org(p_user_id, v_org) then
    raise exception 'User not found';
  end if;

  update public.users
    set is_verified = 1, email_verification_token = null, email_verified_at = now()::text
    where id = p_user_id and is_active = 1;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'verify_manual', 'Manually verified user id=' || p_user_id, v_org);
  return true;
end; $$;

create or replace function public.delete_user_local(p_user_id integer)
  returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_profile_id       int := public.current_profile_id();
  v_org              int := public.current_org_id();
  v_caller_super     boolean := public.current_is_super_admin();
  v_caller_org_admin boolean := false;
  v_target_org_admin boolean := false;
  v_student_id       text;
  v_target_super     boolean := false;
begin
  if not public.current_is_admin() or v_org is null then
    raise exception 'Admin only';
  end if;
  if p_user_id = v_profile_id then
    raise exception 'Cannot delete your own account';
  end if;

  select student_id, coalesce(is_super_admin, false)
    into v_student_id, v_target_super
  from public.users where id = p_user_id;
  if not found then
    raise exception 'User not found';
  end if;

  if not public.is_member_of_org(p_user_id, v_org) then
    raise exception 'User not found';
  end if;
  if v_target_super then
    raise exception 'Cannot delete a platform administrator';
  end if;

  select coalesce(m.is_admin, false) into v_caller_org_admin
  from public.memberships m
  where m.user_id = v_profile_id and m.org_id = v_org and m.status = 'active';

  select coalesce(m.is_admin, false) into v_target_org_admin
  from public.memberships m
  where m.user_id = p_user_id and m.org_id = v_org and m.status = 'active';

  if v_target_org_admin and not (v_caller_super or v_caller_org_admin) then
    raise exception 'Organization administrator required to delete an administrator';
  end if;

  if exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id and m.org_id <> v_org
  ) or exists (
    select 1 from public.attendance a
    where a.student_id = v_student_id and a.org_id <> v_org
  ) or exists (
    select 1 from public.attendance_summary s
    where s.student_id = v_student_id and s.org_id <> v_org
  ) then
    raise exception 'User also belongs to another organization';
  end if;

  if v_target_org_admin
     and (
       select count(*) from public.memberships m
       join public.users u on u.id = m.user_id
       where m.org_id = v_org and m.is_admin and m.status = 'active' and u.is_active = 1
     ) <= 1 then
    raise exception 'Cannot delete the last admin';
  end if;

  if v_student_id = 'ADMIN001'
     and (select count(*) from public.users where is_admin = 1 and is_active = 1) <= 1 then
    raise exception 'Cannot delete the last admin';
  end if;

  if exists (select 1 from public.sanctions where user_id = p_user_id)
     or exists (select 1 from atenza_finance.enrollments where student = p_user_id)
     or exists (select 1 from atenza_finance.assessments where student = p_user_id)
     or exists (select 1 from atenza_finance.journal where actor = p_user_id)
     or exists (select 1 from atenza_finance.campaigns where proposed_by = p_user_id or reviewed_by = p_user_id)
     or exists (select 1 from atenza_finance.periods where created_by = p_user_id)
     or exists (select 1 from atenza_finance.history where actor = p_user_id) then
    raise exception 'Cannot delete a member with financial or sanction history. Deactivate the account instead.';
  end if;

  perform public.purge_member_row(p_user_id, v_profile_id);

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'delete_user', 'Deleted ' || v_student_id || ' (id ' || p_user_id || ')', v_org);
  return true;
end; $$;

create or replace function public.delete_all_members()
  returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_ids        int[];
  v_sids       text[];
  v_deleted    int := 0;
  v_skipped    int := 0;
begin
  if not public.current_is_admin() or v_org is null then
    raise exception 'Admin only';
  end if;

  select array_agg(u.id), array_agg(u.student_id)
    into v_ids, v_sids
    from public.users u
    join public.memberships m on m.user_id = u.id and m.org_id = v_org and m.status = 'active'
   where coalesce(u.is_admin, 0) = 0
     and coalesce(u.is_super_admin, false) = false
     and not m.is_admin
     and u.id <> v_profile_id
     and u.student_id <> 'ADMIN001'
     and not exists (
       select 1 from public.memberships m2
       where m2.user_id = u.id and m2.org_id <> v_org
     )
     and not exists (
       select 1 from public.attendance a2
       where a2.student_id = u.student_id and a2.org_id <> v_org
     )
     and not exists (
       select 1 from public.attendance_summary s2
       where s2.student_id = u.student_id and s2.org_id <> v_org
     )
     and not exists (select 1 from public.sanctions where user_id = u.id)
     and not exists (select 1 from atenza_finance.enrollments where student = u.id)
     and not exists (select 1 from atenza_finance.assessments where student = u.id)
     and not exists (select 1 from atenza_finance.journal where actor = u.id)
     and not exists (select 1 from atenza_finance.campaigns where proposed_by = u.id or reviewed_by = u.id)
     and not exists (select 1 from atenza_finance.periods where created_by = u.id)
     and not exists (select 1 from atenza_finance.history where actor = u.id);

  select count(*) into v_skipped
    from public.users u
    join public.memberships m on m.user_id = u.id and m.org_id = v_org and m.status = 'active'
   where coalesce(u.is_admin, 0) = 0
     and not m.is_admin
     and (v_ids is null or not (u.id = any(v_ids)));

  if v_ids is not null then
    update public.attendance     set scanned_by   = v_profile_id where scanned_by   = any(v_ids);
    update public.events         set created_by   = v_profile_id where created_by   = any(v_ids);
    update public.announcements  set created_by   = v_profile_id where created_by   = any(v_ids);
    update public.officer_roles  set assigned_by  = v_profile_id where assigned_by  = any(v_ids);
    update public.report_exports set generated_by = v_profile_id where generated_by = any(v_ids);

    delete from public.officer_roles      where user_id    = any(v_ids);
    delete from public.attendance         where student_id = any(v_sids) and org_id = v_org;
    delete from public.attendance_summary where student_id = any(v_sids) and org_id = v_org;
    delete from public.notifications      where user_id    = any(v_ids);
    delete from public.audit_logs         where user_id    = any(v_ids);
    delete from public.users              where id         = any(v_ids);

    v_deleted := array_length(v_ids, 1);
  end if;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (
    v_profile_id,
    'delete_all_members',
    'Deleted ' || v_deleted || ' member account(s); ' || v_skipped || ' preserved',
    v_org
  );

  return v_deleted;
end; $$;

-- Direct profile contact/photo updates are self-service (or super-admin) only.
drop policy if exists users_update on public.users;
create policy users_update on public.users
  for update to authenticated
  using (
    (auth.uid()::text = auth_user_id and is_active = 1)
    or public.current_is_super_admin()
  )
  with check (
    (auth.uid()::text = auth_user_id and is_active = 1)
    or public.current_is_super_admin()
  );

-- 4. Role allowlist, self-escalation guard, and officer-management hardening.
create or replace function public.assign_officer(p_student_id text, p_role text)
  returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_target_id        int;
  v_profile_id       int := public.current_profile_id();
  v_org              int := public.current_org_id();
  v_role             text := btrim(coalesce(p_role, ''));
  v_caller_org_admin boolean := false;
begin
  if not public.current_is_admin() or v_org is null then
    raise exception 'Admin only';
  end if;
  if not exists (select 1 from public.organizations where id = v_org and is_active) then
    raise exception 'Organization unavailable';
  end if;
  if v_role not in (
    'President', 'Vice President', 'PIO', 'Deputy PIO',
    'Secretary', 'Deputy Secretary',
    'Treasurer', 'Deputy Treasurer',
    'Auditor', 'Deputy Auditor',
    'Year Representative', 'Class Representative'
  ) then
    raise exception 'Invalid officer role';
  end if;

  select id into v_target_id
  from public.users
  where student_id = p_student_id and is_active = 1;

  if not found or not public.is_member_of_org(v_target_id, v_org) then
    raise exception 'Student not found';
  end if;

  select coalesce(m.is_admin, false) into v_caller_org_admin
  from public.memberships m
  where m.user_id = v_profile_id and m.org_id = v_org and m.status = 'active';

  if v_target_id = v_profile_id and not (public.current_is_super_admin() or v_caller_org_admin) then
    raise exception 'Cannot change your own officer role';
  end if;

  update public.officer_roles
  set is_active = 0
  where user_id = v_target_id and is_active = 1 and org_id = v_org;

  insert into public.officer_roles (user_id, role, assigned_by, is_active, org_id)
  values (v_target_id, v_role, v_profile_id, 1, v_org)
  on conflict (user_id, org_id, role) do update
    set is_active = 1,
        assigned_by = excluded.assigned_by,
        assigned_at = current_timestamp::text;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'assign_officer', p_student_id || ' -> ' || v_role, v_org);
  return true;
end; $$;

create or replace function public.remove_officer(p_user_id integer, p_role text)
  returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_role       text := nullif(btrim(coalesce(p_role, '')), '');
begin
  if not public.current_is_admin() or v_org is null then
    raise exception 'Admin only';
  end if;
  if not public.is_member_of_org(p_user_id, v_org) then
    raise exception 'User not found';
  end if;

  update public.officer_roles
  set is_active = 0
  where user_id = p_user_id
    and is_active = 1
    and org_id = v_org
    and (v_role is null or role = v_role);

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'remove_officer', 'user_id=' || p_user_id || ' role=' || coalesce(v_role, '*'), v_org);
  return true;
end; $$;

create or replace function public.delete_all_roles()
  returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_removed    int := 0;
begin
  if not public.current_is_admin() or v_org is null then
    raise exception 'Admin only';
  end if;

  delete from public.officer_roles where org_id = v_org;
  get diagnostics v_removed = row_count;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'delete_all_roles',
          'Deleted ' || v_removed || ' officer role assignment(s)', v_org);

  return v_removed;
end; $$;

-- 5. Representative boundaries, duplicate review scoping, audit log isolation, and list_organizations.
drop policy if exists attendance_select on public.attendance;
create policy attendance_select on public.attendance
  for select to authenticated
  using (
    public.current_is_super_admin()
    or (
      org_id = public.current_org_id()
      and (
        student_id = public.current_student_id()
        or public.current_is_admin()
        or public.current_is_management_officer()
        or (public.current_is_officer() and scanned_by = public.current_profile_id())
      )
    )
  );

drop policy if exists summary_select on public.attendance_summary;
create policy summary_select on public.attendance_summary
  for select to authenticated
  using (
    public.current_is_super_admin()
    or (
      org_id = public.current_org_id()
      and (
        student_id = public.current_student_id()
        or public.current_is_admin()
        or public.current_is_management_officer()
      )
    )
  );

drop policy if exists reviews_select_officer on public.duplicate_scan_reviews;
create policy reviews_select_officer on public.duplicate_scan_reviews
  for select to authenticated
  using (
    public.current_is_super_admin()
    or (
      org_id = public.current_org_id()
      and (public.current_is_admin() or public.current_is_management_officer())
    )
  );

drop policy if exists reviews_resolve_officer on public.duplicate_scan_reviews;
create policy reviews_resolve_officer on public.duplicate_scan_reviews
  for update to authenticated
  using (
    public.current_is_super_admin()
    or (
      org_id = public.current_org_id()
      and (public.current_is_admin() or public.current_is_management_officer())
    )
  );

create or replace function public.list_duplicate_reviews(p_limit integer default 100)
  returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_rows jsonb;
  v_org  int := public.current_org_id();
begin
  if v_org is null or not (public.current_is_admin() or public.current_is_management_officer()) then
    raise exception 'Officer or admin only';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb)
    into v_rows
    from (
      select review_id, client_scan_id, student_id, student_name, section,
             event_id, event_name, session_type, scan_time, attendance_date,
             reason, status, created_at
      from public.duplicate_scan_reviews
      where status = 'open'
        and org_id = v_org
      order by created_at desc
      limit p_limit
    ) r;
  return v_rows;
end; $$;

create or replace function public.resolve_duplicate_reviews(p_review_ids bigint[], p_resolution text)
  returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_done       int;
begin
  if v_org is null or not (public.current_is_admin() or public.current_is_management_officer()) then
    raise exception 'Officer or admin only';
  end if;
  if p_resolution not in ('resolved', 'dismissed') then
    raise exception 'Invalid resolution';
  end if;
  update public.duplicate_scan_reviews
    set status = p_resolution, resolution = p_resolution,
        reviewed_by = v_profile_id, reviewed_at = now()
    where status = 'open'
      and review_id = any(p_review_ids)
      and org_id = v_org;
  get diagnostics v_done = row_count;
  return v_done;
end; $$;

drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    public.current_is_super_admin()
    or (public.current_is_admin() and org_id = public.current_org_id())
  );

create or replace function public.list_organizations()
  returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb)
    from (
      select jsonb_build_object(
               'id', o.id, 'name', o.name, 'slug', o.slug, 'is_active', o.is_active,
               'members', (select count(*) from public.memberships m
                            where m.org_id = o.id and m.status = 'active'),
               'events',  (select count(*) from public.events e where e.org_id = o.id)
             ) as x
      from public.organizations o
      where public.current_is_super_admin()
         or exists (
           select 1 from public.memberships m
           where m.user_id = public.current_profile_id()
             and m.org_id = o.id
             and m.status = 'active'
         )
    ) q;
$$;

-- 6. Explicit function & schema privileges (guard against hosted default grants).
revoke usage on schema atenza_private from public, anon, authenticated;

revoke all on function
  public.current_org_id(),
  public.is_member_of(integer),
  public.current_is_admin(),
  public.current_is_officer(),
  public.current_is_management_officer(),
  public.can_create_events(),
  public.can_manage_sanctions(),
  public.organization_admin(integer, text, jsonb),
  public.set_user_active(integer, boolean),
  public.verify_user(integer),
  public.delete_user_local(integer),
  public.delete_all_members(),
  public.assign_officer(text, text),
  public.remove_officer(integer, text),
  public.delete_all_roles(),
  public.list_duplicate_reviews(integer),
  public.resolve_duplicate_reviews(bigint[], text),
  public.list_organizations()
from public, anon, service_role;

grant execute on function
  public.current_org_id(),
  public.is_member_of(integer),
  public.current_is_admin(),
  public.current_is_officer(),
  public.current_is_management_officer(),
  public.can_create_events(),
  public.can_manage_sanctions(),
  public.organization_admin(integer, text, jsonb),
  public.set_user_active(integer, boolean),
  public.verify_user(integer),
  public.delete_user_local(integer),
  public.delete_all_members(),
  public.assign_officer(text, text),
  public.remove_officer(integer, text),
  public.delete_all_roles(),
  public.list_duplicate_reviews(integer),
  public.resolve_duplicate_reviews(bigint[], text),
  public.list_organizations()
to authenticated;

notify pgrst, 'reload schema';
commit;
