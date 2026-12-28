-- P0 access-control hardening. Apply after migrations 026–033.
-- Idempotent: safe to run more than once without stripping 033 guards.
begin;

-- P0-1: Enforce column-level self-update grants on public.users and require an
-- active account plus an explicit WITH CHECK clause on users_update.
revoke update on public.users from public, anon, authenticated;
grant update (email, contact, photo) on public.users to authenticated;

drop policy if exists users_update on public.users;
create policy users_update on public.users
  for update to authenticated
  using (
    (auth.uid()::text = auth_user_id and is_active = 1)
    or public.current_is_super_admin()
    or (public.current_is_admin() and public.is_member_of_org(public.users.id, public.current_org_id()))
  )
  with check (
    (auth.uid()::text = auth_user_id and is_active = 1)
    or public.current_is_super_admin()
    or (public.current_is_admin() and public.is_member_of_org(public.users.id, public.current_org_id()))
  );

-- P0-3: Require an active user profile for platform super-admin checks.
create or replace function public.current_is_super_admin()
  returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce(
      (select is_super_admin from public.users
        where auth_user_id = auth.uid()::text and is_active = 1
        limit 1),
      false
    );
$$;

-- P0-2: Require active memberships for both actor and target student in 026
-- finance helpers/RPCs so suspended org admins or students cannot act.
create or replace function atenza_finance.can_confirm(p_org integer, p_student integer)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.users u
    join public.organizations o on o.id=u.org_id and o.is_active
    join public.memberships m on m.user_id=u.id and m.org_id=o.id and m.status='active'
    join public.officer_roles r on r.user_id=u.id and r.org_id=o.id
    where u.auth_user_id=auth.uid()::text and u.is_active=1 and o.id=p_org
      and u.id<>p_student and r.is_active=1
      and r.role in ('Treasurer','Deputy Treasurer','Auditor','Deputy Auditor')
      and exists (
        select from public.memberships
        where org_id=o.id and user_id=p_student and status='active'
      )
  );
$$;

create or replace function atenza_finance.manage(p_org integer, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_id integer;
  period atenza_finance.periods;
  enrollment atenza_finance.enrollments;
  d1 date;
  d2 date;
  target integer;
begin
  select u.id into actor_id from public.users u
    join public.memberships m on m.user_id=u.id and m.org_id=u.org_id and m.status='active'
    join public.organizations o on o.id=m.org_id
    where u.auth_user_id=auth.uid()::text and u.is_active=1 and u.org_id=p_org
      and o.is_active and m.is_admin;
  if actor_id is null then raise exception 'Organization administrator required.' using errcode='42501'; end if;

  if p_action='list' then
    return coalesce((select jsonb_agg(to_jsonb(s) order by s.starts desc) from (
      select p.id,p.year_start,p.term,p.starts,p.ends,count(e.student)::int as enrolled
      from atenza_finance.periods p left join atenza_finance.enrollments e
        on e.period_id=p.id and e.org_id=p.org_id where p.org_id=p_org group by p.id
    ) s),'[]'::jsonb);
  end if;

  d1 := (p_data->>'starts')::date;
  d2 := (p_data->>'ends')::date;
  if p_action='create' then
    perform pg_advisory_xact_lock(26001,p_org);
    if d1 is null or d2 is null or d1>d2 then raise exception 'Check the semester dates.'; end if;
    if exists (select from atenza_finance.periods where org_id=p_org and starts<=d2 and ends>=d1)
      then raise exception 'These dates overlap another semester.'; end if;
    insert into atenza_finance.periods(org_id,year_start,term,starts,ends,created_by)
      values(p_org,(p_data->>'year_start')::integer,p_data->>'term',d1,d2,actor_id) returning * into period;
    insert into atenza_finance.history values(p_org,period.id,actor_id,default,to_jsonb(period));
    return to_jsonb(period.id);
  end if;

  select * into period from atenza_finance.periods where org_id=p_org and id=(p_data->>'period')::uuid;
  if not found then raise exception 'Semester not found.'; end if;
  if p_action='roster' then
    return coalesce((select jsonb_agg(jsonb_build_object('student',student,'enrolled',enrolled,'last_day',last_day))
      from atenza_finance.enrollments where org_id=p_org and period_id=period.id),'[]'::jsonb);
  end if;
  if p_action is distinct from 'enroll' then raise exception 'Unknown semester action.'; end if;
  target := (p_data->>'student')::integer;
  if not exists (select from public.memberships where org_id=p_org and user_id=target and status='active')
    then raise exception 'Student is not a member of this organization.'; end if;
  if d1 is null or d2 is null or d1<period.starts or d2>period.ends or d1>d2
    then raise exception 'Enrollment must fall within the semester.'; end if;
  insert into atenza_finance.enrollments values(p_org,period.id,target,d1,d2)
    on conflict(org_id,period_id,student) do update set enrolled=excluded.enrolled,last_day=excluded.last_day
    where (atenza_finance.enrollments.enrolled,atenza_finance.enrollments.last_day) is distinct from (excluded.enrolled,excluded.last_day)
    returning * into enrollment;
  if found then
    insert into atenza_finance.history values(p_org,period.id,actor_id,default,to_jsonb(enrollment));
  end if;
  return to_jsonb(target);
end;
$$;
revoke all on function atenza_finance.can_confirm(integer,integer), atenza_finance.manage(integer,text,jsonb) from public,anon,authenticated;
grant execute on function atenza_finance.manage(integer,text,jsonb) to authenticated;

-- P0-5a: Require an active organization in attendance_cases while preserving
-- the 033 advisory lock on final decisions.
create or replace function public.attendance_cases(p_org integer,p_event text,p_action text default 'list',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor int := public.current_profile_id(); sid text; can_review boolean; investigator boolean; finance boolean;
  ev public.events%rowtype; c atenza_reviews.cases%rowtype; result jsonb; item jsonb; bytes bytea;
  today date := (now() at time zone 'Asia/Manila')::date; deadline date; due_date date;
  note text := btrim(coalesce(p_data->>'note','')); target text; old_mark text; new_mark text;
begin
  if auth.uid() is null or actor is null or p_org is distinct from public.current_org_id()
    or public.is_member_of_org(actor,p_org) is not true
    or not exists (select 1 from public.organizations where id = p_org and is_active) then
    raise exception 'Active membership required';
  end if;
  select student_id into strict sid from public.users where id=actor and is_active=1 and auth_user_id=auth.uid()::text;
  select m.is_admin or exists(select from public.officer_roles where org_id=p_org and user_id=actor and is_active=1
      and role in ('President','Vice President')) into strict can_review
    from public.memberships m where m.org_id=p_org and m.user_id=actor and m.status='active';
  can_review := coalesce(can_review,false);
  investigator := can_review or exists(select from public.officer_roles where org_id=p_org and user_id=actor and is_active=1
      and role in ('Secretary','Deputy Secretary'));
  finance := exists(select from public.officer_roles where org_id=p_org and user_id=actor and is_active=1
      and role in ('Treasurer','Deputy Treasurer','Auditor','Deputy Auditor'));
  if p_action='inbox' then
    return (select coalesce(jsonb_agg(jsonb_build_object('event',x.event_id,'name',e.event_name,'total',x.n,'overdue',x.late) order by x.late desc),'[]')
      from (select event_id,count(*) n,count(*) filter(where due<today and state in ('submitted','reviewing')) late
        from atenza_reviews.cases where org_id=p_org and ((state in ('submitted','reviewing') and (investigator or student_id=sid))
          or (finance_pending and (finance or student_id=sid))) group by event_id) x
      join public.events e on e.org_id=p_org and e.event_id=x.event_id);
  end if;
  select * into strict ev from public.events where org_id=p_org and event_id=p_event;
  deadline := greatest(coalesce((ev.completed_at at time zone 'Asia/Manila')::date,ev.event_date::date)+7,
    (select until_date from atenza_reviews.extensions where org_id=p_org and event_id=p_event));
  if p_action='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'student',r.student_id,'kind',r.kind,'state',r.state,
      'due',r.due,'overdue',today>r.due and r.state in ('submitted','reviewing'),'original',r.original,'proposed',r.proposed,
      'financePending',r.finance_pending,'canReconcile',finance and r.finance_pending and r.student_id<>sid,
      'canDecide',can_review and r.student_id<>sid and r.requester<>actor and r.reviewer is distinct from actor,
      'canAppeal',r.student_id=sid and r.kind='correction' and not r.appealed and r.state='rejected' and today<=(r.decided at time zone 'Asia/Manila')::date+3,
      'timeline',array(select jsonb_build_object('at',h.at,'action',h.action,'note',h.note) from atenza_reviews.history h
        where h.case_id=r.id and (not h.private or (investigator and sid<>r.student_id)) and (investigator or sid=r.student_id) order by h.seq),
      'files',array(select f.id from atenza_reviews.evidence f where f.case_id=r.id and (investigator or r.student_id=sid)))
      order by r.created desc),'[]') into result from atenza_reviews.cases r where r.org_id=p_org and r.event_id=p_event
      and (r.student_id=sid or investigator or (finance and r.finance_pending));
    return jsonb_build_object('items',result,'deadline',deadline,'reviewer',can_review,'investigator',investigator,
      'canRequest',ev.status='completed' and today<=deadline);
  end if;
  if p_action='file' then
    select jsonb_build_object('mime',f.mime,'data',encode(f.content,'base64')) into strict result from atenza_reviews.evidence f
      join atenza_reviews.cases r on r.id=f.case_id where r.org_id=p_org and r.event_id=p_event and f.id=(p_data->>'id')::uuid
        and (investigator or r.student_id=sid);
    return result;
  end if;
  if length(note) not between 3 and 1500 then raise exception 'Provide a reason (3–1500 characters)'; end if;
  perform pg_advisory_xact_lock(28001,p_org);
  select d::date into due_date from generate_series(today+1,today+7,interval '1 day') d
    where extract(isodow from d)<=5 order by d limit 1 offset 2;
  if p_action='reopen' and can_review and ev.status='completed' then
    insert into atenza_reviews.extensions values(p_org,p_event,today+7)
      on conflict(org_id,event_id) do update set until_date=greatest(atenza_reviews.extensions.until_date,excluded.until_date);
    insert into public.audit_logs(user_id,org_id,action,details) values(actor,p_org,'reopen_corrections',p_event||': '||note);
    return '{}'::jsonb;
  end if;
  if p_action in ('correction','mismatch') then
    target := sid;
    new_mark := p_data->>'mark';
    if p_action='correction' then
      if ev.status is distinct from 'completed' or today>deadline then raise exception 'Correction window closed'; end if;
    else
      if public.current_is_officer() is not true and public.current_is_admin() is not true then raise exception 'Officer required'; end if;
      select a.student_id into strict target from public.attendance a where a.org_id=p_org and a.event_id=p_event
        and a.id=(p_data->>'record')::int and (a.scanned_by=actor or public.current_is_admin());
      new_mark := 'Absent';
    end if;
    if new_mark is null or new_mark not in ('Present','Late','Incomplete','Absent') then raise exception 'Select a classification'; end if;
    select overall_status into old_mark from public.attendance_summary where org_id=p_org and event_id=p_event and student_id=target;
    insert into atenza_reviews.cases(org_id,event_id,student_id,requester,kind,due,proposed,original)
      values(p_org,p_event,target,actor,p_action,due_date,new_mark,old_mark) returning * into c;
  else
    select * into strict c from atenza_reviews.cases where id=(p_data->>'id')::uuid and org_id=p_org and event_id=p_event for update;
    if p_action='appeal' and c.student_id=sid and c.kind='correction' and c.state='rejected' and not c.appealed
      and today<=(c.decided at time zone 'Asia/Manila')::date+3 then
      update atenza_reviews.cases set state='submitted',appealed=true,due=due_date where id=c.id;
    elsif p_action='recommend' and investigator and c.student_id<>sid and c.state in ('submitted','reviewing') then
      update atenza_reviews.cases set state='reviewing' where id=c.id;
    elsif p_action in ('approve','reject') and can_review and c.student_id<>sid and actor<>c.requester
      and c.reviewer is distinct from actor and c.state in ('submitted','reviewing') then
      if p_action='approve' then
        if ev.status is distinct from 'completed' then raise exception 'Finish the event before changing final attendance'; end if;
        perform pg_advisory_xact_lock(hashtextextended(p_event || ':' || c.student_id, 1));
        select overall_status into old_mark from public.attendance_summary where org_id=p_org and student_id=c.student_id and event_id=p_event for update;
        if old_mark is distinct from c.original and c.kind='correction' then raise exception 'Attendance changed. Review the latest record.'; end if;
        insert into public.attendance_summary(org_id,student_id,event_id,overall_status) values(p_org,c.student_id,p_event,c.proposed)
          on conflict(student_id,event_id) do update set overall_status=excluded.overall_status,updated_at=now()::text
          where public.attendance_summary.org_id=p_org;
        if not found then raise exception 'Organization mismatch'; end if;
      end if;
      update atenza_reviews.cases set state=case when p_action='approve' then 'approved' else 'rejected' end,
        reviewer=actor,decided=now(),original=case when p_action='approve' then old_mark else original end,
        finance_pending=p_action='approve' and exists(select from public.sanctions where org_id=p_org and event_id=p_event and student_id=c.student_id)
        where id=c.id;
    elsif p_action='reconciled' and finance and c.student_id<>sid and c.finance_pending then
      update atenza_reviews.cases set finance_pending=false where id=c.id;
    else raise exception 'Action unavailable for this account or case'; end if;
  end if;
  if p_action in ('correction','appeal') then
    if jsonb_array_length(p_data->'files')+(select count(*) from atenza_reviews.evidence where case_id=c.id)>3 then raise exception 'Maximum three files per case'; end if;
    for item in select * from jsonb_array_elements(p_data->'files') loop
      bytes:=decode(item->>'data','base64');
      if not (case item->>'mime' when 'image/jpeg' then substring(bytes,1,3)=decode('ffd8ff','hex')
        when 'image/png' then substring(bytes,1,8)=decode('89504e470d0a1a0a','hex')
        when 'application/pdf' then substring(bytes,1,5)=decode('255044462d','hex') else false end) then
        raise exception 'Only PNG, JPG and PDF files are accepted'; end if;
      insert into atenza_reviews.evidence values(gen_random_uuid(),c.id,item->>'mime',bytes);
    end loop;
  end if;
  insert into atenza_reviews.history(case_id,actor,action,note,private) values(c.id,actor,p_action,note,p_action in ('recommend','mismatch','reconciled'));
  insert into public.audit_logs(user_id,org_id,action,details) values(actor,p_org,'attendance_case',
    jsonb_build_object('id',c.id,'action',p_action,'event',p_event,'previous',coalesce(old_mark,c.original),'proposed',c.proposed)::text);
  insert into public.notifications(user_id,org_id,type,title,message,link)
    select u.id,p_org,'attendance','Attendance review',ev.event_name||' · '||p_action,'/events/'||p_event
    from public.users u where u.student_id=c.student_id and p_action in ('approve','reject','mismatch');
  return jsonb_build_object('id',c.id);
end $$;
revoke all on function public.attendance_cases(integer,text,text,jsonb) from public,anon;
grant execute on function public.attendance_cases(integer,text,text,jsonb) to authenticated;

-- P0-5b: Require an active organization in station_control while preserving
-- the 033 operator_lock_active check.
create or replace function public.station_control(p_org int,p_event text,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid int:=public.current_profile_id(); manager boolean:=public.current_is_admin() is true;
  monitor boolean; station uuid:=(p_data->>'id')::uuid; ev public.events%rowtype; labels text[];
  label_text text:=btrim(p_data->>'label'); note text:=btrim(p_data->>'note'); result jsonb;
begin
  if auth.uid() is null or uid is null or p_org is distinct from public.current_org_id()
    or public.is_member_of_org(uid,p_org) is not true
    or not exists (select 1 from public.organizations where id = p_org and is_active)
    or not (manager or public.current_is_officer() is true)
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
    -- operator_lock_active: report the effective lock even on a new device.
    if exists(select from atenza_reviews.stations t where t.org_id=p_org and t.event_id=p_event
       and t.operator_id=uid and t.locked and t.closed is null) then
      result:=jsonb_set(result,'{locked}','true'::jsonb);
    end if;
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
