-- Staging, after 029. Keep evidence and investigation notes out of public tables.
begin;
create schema if not exists atenza_reviews;
revoke all on schema atenza_reviews from public,anon,authenticated;
create table if not exists atenza_reviews.cases (
  id uuid primary key default gen_random_uuid(), org_id integer not null, event_id text not null,
  student_id text not null, requester integer not null, kind text not null check(kind in ('correction','mismatch')),
  state text not null default 'submitted' check(state in ('submitted','reviewing','approved','rejected')),
  appealed boolean not null default false, reviewer integer, created timestamptz not null default now(),
  decided timestamptz, due date not null, proposed text not null, original text, finance_pending boolean not null default false
);
create unique index if not exists single_case on atenza_reviews.cases(org_id,event_id,student_id,kind);
create index if not exists cases_due on atenza_reviews.cases(org_id,state,due);
create table if not exists atenza_reviews.history (
  seq bigint generated always as identity primary key, case_id uuid not null references atenza_reviews.cases,
  actor integer not null, action text not null, note text not null, at timestamptz not null default now(), private boolean not null
);
create index if not exists case_history on atenza_reviews.history(case_id,seq);
create table if not exists atenza_reviews.evidence (
  id uuid primary key default gen_random_uuid(), case_id uuid not null references atenza_reviews.cases,
  mime text not null, content bytea not null check(octet_length(content) between 1 and 5242880)
);
create index if not exists case_files on atenza_reviews.evidence(case_id);
create table if not exists atenza_reviews.extensions (
  org_id integer not null,event_id text not null,until_date date not null,primary key(org_id,event_id)
);
revoke all on all tables in schema atenza_reviews from public,anon,authenticated;
alter table atenza_reviews.cases enable row level security;
alter table atenza_reviews.history enable row level security;
alter table atenza_reviews.evidence enable row level security;
alter table atenza_reviews.extensions enable row level security;

create or replace function public.attendance_cases(p_org integer,p_event text,p_action text default 'list',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor int := public.current_profile_id(); sid text; can_review boolean; investigator boolean; finance boolean;
  ev public.events%rowtype; c atenza_reviews.cases%rowtype; result jsonb; item jsonb; bytes bytea;
  today date := (now() at time zone 'Asia/Manila')::date; deadline date; due_date date;
  note text := btrim(coalesce(p_data->>'note','')); target text; old_mark text; new_mark text;
begin
  if auth.uid() is null or actor is null or p_org is distinct from public.current_org_id()
    or public.is_member_of_org(actor,p_org) is not true then raise exception 'Active membership required'; end if;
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

create or replace function atenza_reviews.hold_sanction() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(28001,new.org_id);
  if exists(select from atenza_reviews.cases where org_id=new.org_id and student_id=new.student_id and event_id=new.event_id
    and state in ('submitted','reviewing')) then return null; end if;
  return new;
end $$;
drop trigger if exists hold_disputed_sanctions on public.sanctions;
create trigger hold_disputed_sanctions before insert on public.sanctions for each row execute function atenza_reviews.hold_sanction();
commit;
