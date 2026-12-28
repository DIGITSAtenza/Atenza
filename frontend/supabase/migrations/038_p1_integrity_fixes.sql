-- P1 data integrity, multi-org uniqueness, sanctions scoping, cross-actor
-- journal guard, and financial preservation checks. Apply after migration 037.
-- Idempotent: safe to run more than once without stripping 033 guards.
begin;

-- P1-1: Full-day attendance summary classification order, preserving the 033
-- approved-case override during recalculation.
create or replace function public.update_attendance_summary(p_student_id text, p_event_id text)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_rec record;
  v_am_in text := null; v_am_out text := null; v_pm_in text := null; v_pm_out text := null;
  v_am_status text := 'Absent'; v_pm_status text := 'Absent';
  v_has_am int; v_has_pm int; v_org int;
  v_overall text;
begin
  select has_am_session, has_pm_session, org_id into v_has_am, v_has_pm, v_org
    from public.events where event_id = p_event_id;

  for v_rec in
    select session_type, scan_time, status from public.attendance
    where student_id = p_student_id and event_id = p_event_id
  loop
    case v_rec.session_type
      when 'am_in'  then v_am_in  := v_rec.scan_time; v_am_status := v_rec.status;
      when 'am_out' then v_am_out := v_rec.scan_time;
      when 'pm_in'  then v_pm_in  := v_rec.scan_time; v_pm_status := v_rec.status;
      when 'pm_out' then v_pm_out := v_rec.scan_time;
    end case;
  end loop;

  if v_am_in is not null and v_am_out is not null then
    null;
  elsif v_am_in is not null or v_am_out is not null then
    v_am_status := 'Incomplete';
  end if;

  if v_pm_in is not null and v_pm_out is not null then
    null;
  elsif v_pm_in is not null or v_pm_out is not null then
    v_pm_status := 'Incomplete';
  end if;

  if v_has_am = 1 and v_has_pm = 0 then
    v_overall := v_am_status;
  elsif v_has_am = 0 and v_has_pm = 1 then
    v_overall := v_pm_status;
  elsif v_has_am = 1 and v_has_pm = 1 then
    if v_am_status = 'Absent' and v_pm_status = 'Absent' then
      v_overall := 'Absent';
    elsif v_am_status in ('Absent', 'Incomplete') or v_pm_status in ('Absent', 'Incomplete') then
      v_overall := 'Incomplete';
    elsif v_am_status = 'Late' or v_pm_status = 'Late' then
      v_overall := 'Late';
    else
      v_overall := 'Present';
    end if;
  else
    v_overall := 'Absent';
  end if;

  v_overall := coalesce((select r.proposed from atenza_reviews.cases r
    where r.org_id=v_org and r.event_id=p_event_id and r.student_id=p_student_id and r.state='approved'
    order by r.decided desc, r.id desc limit 1), v_overall);

  insert into public.attendance_summary (
    student_id, event_id, am_status, pm_status, overall_status,
    am_time_in, am_time_out, pm_time_in, pm_time_out, org_id
  ) values (
    p_student_id, p_event_id, v_am_status, v_pm_status, v_overall,
    v_am_in, v_am_out, v_pm_in, v_pm_out, v_org
  )
  on conflict (student_id, event_id) do update set
    am_status      = excluded.am_status,
    pm_status      = excluded.pm_status,
    overall_status = excluded.overall_status,
    am_time_in     = excluded.am_time_in,
    am_time_out    = excluded.am_time_out,
    pm_time_in     = excluded.pm_time_in,
    pm_time_out    = excluded.pm_time_out,
    updated_at     = now()::text;
end; $function$;
revoke execute on function public.update_attendance_summary(text, text) from public, anon, authenticated;

-- P1-2: Scope officer_roles uniqueness per organization so a user can hold one
-- active role per organization without colliding across tenants.
drop index if exists public.idx_officer_roles_one_active_user;
create unique index if not exists idx_officer_roles_one_active_user_org
  on public.officer_roles (user_id, org_id)
  where is_active = 1;

do $migration$
declare
  v_con record;
  v_cols text[];
  v_has_org_unique boolean := false;
begin
  for v_con in
    select conname, conkey
    from pg_constraint
    where conrelid = 'public.officer_roles'::regclass
      and contype = 'u'
  loop
    select array_agg(a.attname::text order by a.attname::text) into v_cols
    from unnest(v_con.conkey) as k(attnum)
    join pg_attribute a on a.attrelid = 'public.officer_roles'::regclass and a.attnum = k.attnum;

    if v_cols = array['role', 'user_id'] then
      execute format('alter table public.officer_roles drop constraint %I', v_con.conname);
    elsif v_cols = array['org_id', 'role', 'user_id'] then
      v_has_org_unique := true;
    end if;
  end loop;

  if not v_has_org_unique then
    alter table public.officer_roles
      add constraint officer_roles_user_id_org_id_role_key unique (user_id, org_id, role);
  end if;
end $migration$;

create or replace function public.assign_officer(p_student_id text, p_role text)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_target_id  int;
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
begin
  if not public.current_is_admin() then
    raise exception 'Admin only';
  end if;
  if not exists (select 1 from public.organizations where id = v_org and is_active) then
    raise exception 'Organization unavailable';
  end if;

  select id into v_target_id
  from public.users
  where student_id = p_student_id and is_active = 1;

  if not found or not public.is_member_of_org(v_target_id, v_org) then
    raise exception 'Student not found';
  end if;

  update public.officer_roles
  set is_active = 0
  where user_id = v_target_id and is_active = 1 and org_id = v_org;

  insert into public.officer_roles (user_id, role, assigned_by, is_active, org_id)
  values (v_target_id, p_role, v_profile_id, 1, v_org)
  on conflict (user_id, org_id, role) do update
    set is_active = 1,
        assigned_by = excluded.assigned_by,
        assigned_at = current_timestamp::text;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'assign_officer', p_student_id || ' -> ' || p_role, v_org);
  return true;
end; $function$;
revoke all on function public.assign_officer(text, text) from public, anon;
grant execute on function public.assign_officer(text, text) to authenticated;

-- P1-3: Scope generate_sanctions to active org memberships (not mutable
-- users.org_id), exclude only active officers of v_org, and exempt Late along
-- with Present attendance.
create or replace function public.generate_sanctions(p_event_id text)
  returns int
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_org     int := public.current_org_id();
  v_profile int := public.current_profile_id();
  v_count   int := 0;
  v_user    record;
begin
  if not public.can_manage_sanctions() then
    raise exception 'Not authorized';
  end if;
  if not exists (select 1 from public.organizations where id = v_org and is_active) then
    raise exception 'Organization unavailable';
  end if;
  if not exists (select 1 from public.events where event_id = p_event_id and org_id = v_org) then
    raise exception 'Event not found';
  end if;

  for v_user in
    select u.id, u.student_id
    from public.memberships m
    join public.users u on u.id = m.user_id
    where m.org_id = v_org
      and m.status = 'active'
      and u.is_active = 1
      and not m.is_admin
      and not exists (
        select 1 from public.officer_roles r
        where r.user_id = u.id and r.org_id = v_org and r.is_active = 1
      )
  loop
    if not exists (
      select 1 from public.attendance_summary s
      where s.org_id = v_org
        and s.student_id = v_user.student_id
        and s.event_id = p_event_id
        and s.overall_status in ('Present', 'Late')
    ) then
      insert into public.sanctions (sanction_id, user_id, student_id, event_id, amount, org_id, created_by)
      values (
        'SAN-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(md5(random()::text), 1, 2)),
        v_user.id, v_user.student_id, p_event_id, 50.00, v_org, v_profile
      )
      on conflict (user_id, event_id) do nothing;
      if found then
        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile, 'generate_sanctions', v_count || ' sanctions for ' || p_event_id, v_org);
  return v_count;
end; $function$;
revoke all on function public.generate_sanctions(text) from public, anon;
grant execute on function public.generate_sanctions(text) to authenticated;

-- P1-4: Canonical finance_journal preserving 033 attendanceHolds and rejecting
-- cross-actor request_id collisions cleanly.
create or replace function public.finance_journal(p_auth uuid,p_org int,p_request uuid,p_version text,p_entries jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare uid int; sid text; snapshot jsonb; version text;
begin
  perform pg_advisory_xact_lock(28001,p_org);
  select u.id,u.student_id into strict uid,sid from public.users u
  join public.memberships m on m.user_id=u.id and m.org_id=u.org_id
  join public.organizations o on o.id=m.org_id
  where u.auth_user_id=p_auth::text and u.org_id=p_org and u.is_active=1 and m.status='active' and o.is_active;
  select jsonb_build_object('actor',sid,
    'people',array(select jsonb_build_object('id',u.student_id,'name',concat_ws(' ',u.first_name,u.last_name),
      'section',coalesce(u.section,''),'year',coalesce(u.year_level,''),'admin',m.is_admin,
      'roles',array(select r.role from public.officer_roles r where r.user_id=u.id and r.org_id=p_org and r.is_active=1 and m.status='active' and u.is_active=1 order by 1))
      from public.memberships m join public.users u on u.id=m.user_id where m.org_id=p_org order by u.id),
    'attendanceHolds',array(select distinct jsonb_build_object('student',c.student_id,'period',p.year_start||' '||p.term)
      from atenza_reviews.cases c join public.events e on e.org_id=c.org_id and e.event_id=c.event_id
      join atenza_finance.periods p on p.org_id=c.org_id and e.event_date between p.starts::text and p.ends::text
      where c.org_id=p_org and (c.state in ('submitted','reviewing') or c.finance_pending) order by 1),
    'periods',array(select year_start||' '||term from atenza_finance.periods where org_id=p_org order by starts desc),
    'open',array(select p.year_start||' '||p.term from atenza_finance.periods p where p.org_id=p_org and
      ((exists(select from public.organizations o where o.id=p_org and o.slug<>'digits') and p.starts<=(now() at time zone 'Asia/Manila')::date) or p.term='summer' or exists(select from atenza_finance.campaigns c where c.period_id=p.id and c.kind='membership')) order by p.starts),
    'enrolled',array(select jsonb_build_object('student',u.student_id,'period',p.year_start||' '||p.term)
      from atenza_finance.enrollments n join atenza_finance.periods p on p.id=n.period_id join public.users u on u.id=n.student
      where n.org_id=p_org order by n.period_id,n.student),
    'debts',array(select x from (
      select jsonb_build_object('id',c.id||':'||u.student_id,'campaign',c.id,'student',u.student_id,'period',p.year_start||' '||p.term,
        'title',c.title,'kind',c.kind,'date',c.effective_on,'cents',c.cents,'legacy',false,'due',c.deadline,'cancelled',coalesce(e.status='cancelled',false)) x
      from atenza_finance.campaigns c join atenza_finance.periods p on p.id=c.period_id
      join (select campaign,student from atenza_finance.assessments where org_id=p_org union all
        select campaign,student from atenza_finance.eligible where org_id=p_org and kind='voluntary') a on a.campaign=c.id
      join public.users u on u.id=a.student left join public.events e on e.event_id=c.event_id and e.org_id=c.org_id where c.org_id=p_org
      union all
      select jsonb_build_object('id',s.sanction_id,'campaign',s.event_id,'student',s.student_id,'period',coalesce(p.year_start||' '||p.term,'Legacy'),
        'title',e.event_name||' · '||s.reason,'kind','sanction','date',e.event_date,'cents',round(s.amount*100),'legacy',s.legacy_settled,'cancelled',e.status='cancelled')
      from public.sanctions s join public.events e on e.event_id=s.event_id and e.org_id=s.org_id
      left join atenza_finance.periods p on p.org_id=s.org_id and e.event_date between p.starts::text and p.ends::text where s.org_id=p_org
    ) q order by x->>'id'),
    'log',array(select t.x from atenza_finance.journal j cross join lateral jsonb_array_elements(j.entries) with ordinality t(x,i) where j.org_id=p_org order by j.seq,t.i)
  ) into snapshot;
  version:=md5(snapshot::text);
  if p_entries is not null and exists(
    select from atenza_finance.journal where org_id=p_org and request_id=p_request and actor<>uid
  ) then
    raise exception 'Duplicate request ID';
  end if;
  if p_entries is not null and not exists(select from atenza_finance.journal where org_id=p_org and request_id=p_request and actor=uid) then
    if version is distinct from p_version then raise exception 'Ledger changed'; end if;
    insert into atenza_finance.journal(org_id,request_id,actor,entries) values(p_org,p_request,uid,p_entries);
    snapshot:=jsonb_set(snapshot,'{log}',(snapshot->'log')||p_entries);
    insert into public.notifications(user_id,org_id,type,title,message,link)
      select u.id,p_org,'finance','Finance · '||(x->>'action'),
        case when x->>'action' in ('collect','gcash') then 'Pending verification. Do not pay again.'
          when x->>'action' in ('confirm','cash') then 'Payment confirmed. Your acknowledgment is available.'
          when x->>'action'='reject' then 'Payment rejected: '||(x->>'note')
          else 'Your financial record changed. Review Activity.' end,'/finance/desk'
      from jsonb_array_elements(p_entries) x join public.users u on u.student_id=x->>'student'
      where x->>'action' in ('collect','gcash','confirm','cash','reject','release','approve','deny','import');
    with transactions as (select j.x from jsonb_array_elements(snapshot->'log') j(x)),
      paid as (select part->>'debt' as debt,sum((part->>'cents')::bigint * case when t.x->>'action' in ('reverse','refund') then -1 else 1 end) as total
        from transactions t cross join lateral jsonb_array_elements(t.x->'parts') part
        where t.x->>'action' in ('confirm','cash','import') or (t.x->>'action' in ('reverse','refund') and exists(
          select from transactions a where a.x->>'action'='approve' and a.x->>'parent'=t.x->>'id')) group by 1)
      update public.sanctions s set status=case when coalesce((select total from paid where debt=s.sanction_id),0)>=s.amount*100 then 'paid' else 'unpaid' end
      where s.org_id=p_org and not s.legacy_settled and exists(select from paid where debt=s.sanction_id);
    version:=md5(snapshot::text);
  end if;
  return snapshot||jsonb_build_object('revision',version);
end $$;
revoke all on function public.finance_journal(uuid,int,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.finance_journal(uuid,int,uuid,text,jsonb) to service_role;

-- P1-5: Guard hard-delete RPCs against removing events or members with
-- sanction or finance history.
create or replace function public.delete_event(p_event_id text)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_event_name text;
begin
  if not public.can_create_events() then
    raise exception 'Not authorized to delete events';
  end if;

  select event_name into v_event_name from public.events where event_id = p_event_id and org_id = v_org;
  if not found then
    raise exception 'Event not found';
  end if;

  if exists (select 1 from public.sanctions where org_id = v_org and event_id = p_event_id)
     or exists (select 1 from atenza_finance.campaigns where org_id = v_org and event_id = p_event_id) then
    raise exception 'Cannot delete an event with financial or sanction history. Cancel it instead.';
  end if;

  delete from public.attendance         where event_id = p_event_id;
  delete from public.attendance_summary where event_id = p_event_id;
  delete from public.announcements      where event_id = p_event_id;
  update public.report_exports set event_id = null where event_id = p_event_id;
  delete from public.events             where event_id = p_event_id;

  insert into public.audit_logs (user_id, action, details, org_id)
  values (v_profile_id, 'delete_event', 'Deleted ' || p_event_id || ' (' || v_event_name || ')', v_org);

  return true;
end; $function$;
revoke all on function public.delete_event(text) from public, anon;
grant execute on function public.delete_event(text) to authenticated;

create or replace function public.delete_user_local(p_user_id integer)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_student_id text;
begin
  if not public.current_is_admin() then
    raise exception 'Admin only';
  end if;

  select student_id into v_student_id from public.users where id = p_user_id;
  if not found then
    raise exception 'User not found';
  end if;

  if not public.is_member_of_org(p_user_id, v_org) then
    raise exception 'User not found';
  end if;
  if exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id and m.org_id <> v_org and m.status = 'active'
  ) then
    raise exception 'User also belongs to another organization';
  end if;

  if exists (
       select 1 from public.memberships
       where user_id = p_user_id and org_id = v_org and is_admin and status = 'active'
     )
     and (
       select count(*) from public.memberships
       where org_id = v_org and is_admin and status = 'active'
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
end; $function$;
revoke all on function public.delete_user_local(integer) from public, anon;
grant execute on function public.delete_user_local(integer) to authenticated;

create or replace function public.delete_all_members()
  returns integer
  language plpgsql
  security definer
  set search_path = ''
as $function$
declare
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_ids        int[];
  v_sids       text[];
  v_deleted    int := 0;
  v_skipped    int := 0;
begin
  if not public.current_is_admin() then
    raise exception 'Admin only';
  end if;

  select array_agg(u.id), array_agg(u.student_id)
    into v_ids, v_sids
    from public.users u
    join public.memberships m on m.user_id = u.id and m.org_id = v_org and m.status = 'active'
   where coalesce(u.is_admin, 0) = 0
     and not m.is_admin
     and u.id <> v_profile_id
     and u.student_id <> 'ADMIN001'
     and not exists (
       select 1 from public.memberships m2
       where m2.user_id = u.id and m2.org_id <> v_org and m2.status = 'active'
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
    delete from public.attendance         where student_id = any(v_sids);
    delete from public.attendance_summary where student_id = any(v_sids);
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
end; $function$;
revoke all on function public.delete_all_members() from public, anon;
grant execute on function public.delete_all_members() to authenticated;

commit;
