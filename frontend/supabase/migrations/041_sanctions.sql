-- Apply after 040. The Worker continues to post all money movements.
begin;
alter table public.sanctions add column if not exists resolution text check (resolution in ('waived','refunded'));
grant select(resolution) on public.sanctions to service_role;
revoke insert,update,delete on public.sanctions from public,anon,authenticated;
drop policy if exists sanctions_insert on public.sanctions;
drop policy if exists sanctions_update on public.sanctions;
revoke execute on function public.generate_sanctions(text) from public,anon,authenticated;

-- Retain the original charge in snapshots and close its balance on explicit resolution.
do $migration$
declare
  body text := pg_get_functiondef('public.finance_journal(uuid,integer,uuid,text,jsonb)'::regprocedure);
  anchor text := $old$'legacy',s.legacy_settled,'cancelled',e.status='cancelled'$old$;
begin
  if position('s.resolution' in body)=0 then
    if position(anchor in body)=0 then raise exception 'Apply finance journal migration 038 first'; end if;
    execute replace(body,anchor,$new$'legacy',s.legacy_settled,'sanctionResolution',s.resolution,'cancelled',(e.status='cancelled' or s.resolution is not null)$new$);
  end if;
end $migration$;

create table if not exists atenza_finance.sanction_history (
  seq bigint generated always as identity primary key,
  sanction integer not null references public.sanctions(id), actor integer not null,
  action text not null, note text not null, at timestamptz not null default now()
);
alter table atenza_finance.sanction_history enable row level security;
revoke all on atenza_finance.sanction_history from public,anon,authenticated;
create index if not exists sanction_history_lookup on atenza_finance.sanction_history(sanction,seq);
create index if not exists sanctions_by_org on public.sanctions(org_id,id);

-- Only the current organization and active reporting roles may use management mode.
create or replace function atenza_finance.sanction_access(p_org int,p_actor int)
returns text language plpgsql stable security definer set search_path='' as $$
declare r text; admin boolean;
begin
  select m.is_admin or u.is_super_admin into admin
  from public.users u join public.memberships m on m.user_id=u.id and m.org_id=u.org_id
  join public.organizations o on o.id=m.org_id
  where u.auth_user_id=auth.uid()::text and u.id=p_actor and u.org_id=p_org
    and u.is_active=1 and o.is_active and m.status='active';
  if not found then raise exception 'Active account required'; end if;
  select role into r from public.officer_roles where org_id=p_org and user_id=p_actor and is_active=1;
  if public.can_manage_sanctions() is true then
    if r in ('Treasurer','Deputy Treasurer') then return 'treasury'; end if;
    if r in ('Auditor','Deputy Auditor') then return 'audit'; end if;
    if admin or r='President' then return 'manager'; end if;
  end if;
  return 'personal';
end $$;
revoke all on function atenza_finance.sanction_access(int,int) from public,anon,authenticated;

create or replace function public.sanction_generation(p_org int,p_actor int,p_event text,p_expected text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ev public.events%rowtype; ids int[]; preview jsonb; token text; inserted int;
begin
  perform pg_advisory_xact_lock(28001,p_org);
  if atenza_finance.sanction_access(p_org,p_actor)='personal' then raise exception 'Manager required'; end if;
  select * into ev from public.events where event_id=p_event and org_id=p_org for share;
  if not found or ev.status is distinct from 'completed' then raise exception 'Completed event required'; end if;
  with roster as (
    select u.id,case
      when exists(select from public.sanctions s where s.org_id=p_org and s.event_id=p_event and s.user_id=u.id) then 'existing'
      when m.is_admin or exists(select from public.officer_roles r where r.org_id=p_org and r.user_id=u.id and r.is_active=1) then 'exempt'
      when exists(select from atenza_reviews.cases c where c.org_id=p_org and c.event_id=p_event and c.student_id=u.student_id
        and c.state in ('submitted','reviewing')) then 'deferred'
      when exists(select from public.attendance_summary a where a.org_id=p_org and a.event_id=p_event and a.student_id=u.student_id
        and a.overall_status in ('Present','Late')) then 'exempt'
      else 'eligible' end bucket
    from public.memberships m join public.users u on u.id=m.user_id
    where m.org_id=p_org and m.status='active' and u.is_active=1
  )
  select array_agg(id order by id) filter(where bucket='eligible'),
    jsonb_build_object('eligible',count(*) filter(where bucket='eligible'),'existing',count(*) filter(where bucket='existing'),
      'deferred',count(*) filter(where bucket='deferred'),'exempt',count(*) filter(where bucket='exempt'),
      'amount',50*count(*) filter(where bucket='eligible'),'name',ev.event_name,'date',ev.event_date),
    md5(jsonb_build_array(p_org,p_event,ev.event_date,ev.event_name,jsonb_agg(jsonb_build_array(id,bucket) order by id))::text)
    into ids,preview,token from roster;
  if p_expected is null then return preview||jsonb_build_object('token',token); end if;
  if token is distinct from p_expected then raise exception 'Preview changed' using errcode='40001'; end if;
  insert into public.sanctions(sanction_id,user_id,student_id,event_id,amount,org_id,created_by)
    select 'SAN-'||gen_random_uuid(),id,student_id,p_event,50,p_org,p_actor from public.users where id=any(ids)
    on conflict(user_id,event_id) do nothing;
  get diagnostics inserted=row_count;
  if inserted<>coalesce(cardinality(ids),0) then raise exception 'Preview changed' using errcode='40001'; end if;
  insert into public.audit_logs(org_id,user_id,action,details) values(p_org,p_actor,'generate_sanctions',p_event||': '||inserted);
  return jsonb_build_object('generated',inserted);
end $$;

-- A correction must not clear the release hold while its financial outcome is undecided.
create or replace function atenza_finance.track_sanction_review()
returns trigger language plpgsql security definer set search_path='' as $$
declare s public.sanctions%rowtype;
begin
  select * into s from public.sanctions where org_id=new.org_id and event_id=new.event_id and student_id=new.student_id;
  if not found then return new; end if;
  if old.finance_pending and not new.finance_pending and s.resolution is null and exists(
    select from public.attendance_summary where org_id=new.org_id and event_id=new.event_id
      and student_id=new.student_id and overall_status in ('Present','Late')
  ) then raise exception 'Resolve the sanction before reconciliation'; end if;
  insert into atenza_finance.sanction_history(sanction,actor,action,note)
    values(s.id,public.current_profile_id(),case when new.finance_pending then 'Attendance corrected' else 'Reconciled' end,new.id::text);
  return new;
end $$;
drop trigger if exists sanction_review on atenza_reviews.cases;
create trigger sanction_review after update of finance_pending on atenza_reviews.cases
  for each row when (old.finance_pending is distinct from new.finance_pending)
  execute function atenza_finance.track_sanction_review();

-- Resolve split payments in centavos. An adjustment affects balances only on approval.
create or replace function atenza_finance.sanction_entries(p_org int)
returns table(debt text, paid bigint, waived bigint, refunded bigint, pending boolean, source text,
              action text, happened timestamptz, officer text, detail text)
language sql stable security definer set search_path='' as $$
  with log as materialized (
    select x,recorded_at from atenza_finance.journal j cross join lateral jsonb_array_elements(j.entries) x
    where j.org_id=p_org
  ), movements as (
    select x,recorded_at,part->>'debt' d,(part->>'cents')::bigint n from log
      cross join lateral jsonb_array_elements(x->'parts') part
      where x->>'action' in ('confirm','cash','import','reverse','refund','collect','gcash')
    union all
    select x,recorded_at,x->>'debt',(x->>'cents')::bigint from log where x->>'action' in ('exempt','appeal','dispute')
  ), decisions as (
    select x->>'parent' parent,x->>'action' decision,recorded_at decided,x->>'actor' reviewer,x->>'note' note
    from log where x->>'action' in ('approve','deny','confirm','reject')
  )
  select d,case when a in ('cash','import','confirm') then n when a in ('refund','reverse') and decision='approve' then -n else 0 end,
    case when a in ('appeal','exempt') and decision='approve' then n else 0 end,
    case when a='refund' and decision='approve' then n else 0 end,
    a not in ('cash','import','confirm') and decision is null,
    case when a in ('cash','confirm') and jsonb_array_length(x->'parts')=1 and not exists(
      select from log l where l.x->>'parent'=m.x->>'id' and l.x->>'action' in ('reverse','refund')
        and not exists(select from decisions z where z.parent=l.x->>'id' and z.decision='deny'))
      then x->>'id' end,
    case a when 'cash' then 'Cash payment confirmed' when 'confirm' then 'Payment verified'
      when 'import' then 'Payment imported' when 'reverse' then 'Reversal' when 'refund' then 'Refund'
      else initcap(a) end ||
    case when a in ('cash','confirm','import') then '' when decision='approve' then ' approved'
      when decision='deny' then ' denied' when decision='confirm' then ' confirmed'
      when decision='reject' then ' rejected' else ' pending' end,coalesce(decided,recorded_at),coalesce(reviewer,x->>'actor'),
    concat_ws(' ',x->>'note',x->>'ref',note)
  from movements m cross join lateral (select m.x->>'action' a) kind
  left join decisions on parent=m.x->>'id'
$$;
revoke all on function atenza_finance.sanction_entries(int) from public,anon,authenticated;

create or replace function public.sanction_page(p_org int,p_actor int,p_manage boolean,p_after int default 0,p_until int default null)
returns jsonb language plpgsql security definer stable set search_path='' as $$
declare access_level text:=atenza_finance.sanction_access(p_org,p_actor); boundary int:=p_until; expected bigint; result jsonb;
begin
  if p_manage is null or (p_manage and access_level='personal') then raise exception 'Manager required'; end if;
  if boundary is null then
    select max(id),count(*) into boundary,expected from public.sanctions
      where org_id=p_org and (p_manage or user_id=p_actor);
  end if;
  with page as (
    select * from public.sanctions where org_id=p_org and (p_manage or user_id=p_actor)
      and id>p_after and id<=boundary order by id limit 200
  ), payments as (
    select debt,sum(paid) paid,sum(waived) waived,sum(refunded) refunded,bool_or(pending) pending,
      max(source) source,(array_agg(paid order by source desc) filter(where source is not null))[1] source_amount,
      max(happened) filter(where paid>0) paid_at,
      jsonb_agg(jsonb_build_object('at',happened,'action',action,'actor',case when p_manage then officer end,
        'note',case when p_manage and p_actor<>s.user_id then detail end) order by happened) timeline
    from atenza_finance.sanction_entries(p_org) join page s on s.sanction_id=debt group by debt
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',s.id,'sanction_id',s.sanction_id,'student_id',s.student_id,'user_id',s.user_id,
    'name',concat_ws(', ',u.last_name,u.first_name),'event_id',e.event_id,
    'events',jsonb_build_object('event_name',e.event_name,'event_date',e.event_date),
    'amount',s.amount,'status',s.status,'reason',s.reason,'paidAt',p.paid_at,
    'paidCents',case when s.legacy_settled or (s.status='paid' and p.paid is null) then round(s.amount*100) else coalesce(p.paid,0) end,
    'waivedCents',coalesce(p.waived,0),'refundedCents',coalesce(p.refunded,0),'cancelled',e.status='cancelled',
    'locked',coalesce(p.pending,false),'resolution',s.resolution,'source',case when p_manage then p.source end,'sourceAmount',case when p_manage then p.source_amount end,
    'legacy',s.legacy_settled,'review',c.id,'reviewVersion',c.version,'caseState',c.state,
    'needsReview',coalesce(c.finance_pending,false),'exempt',coalesce(a.overall_status in ('Present','Late'),false),
    'canRequest',e.status='completed' and (now() at time zone 'Asia/Manila')::date<=greatest(
      coalesce((e.completed_at at time zone 'Asia/Manila')::date,e.event_date::date)+7,ext.until_date)
      and not exists(select from atenza_reviews.cases k where k.org_id=p_org and k.event_id=s.event_id and k.student_id=s.student_id and k.kind='correction'),
    'timeline',jsonb_build_array(jsonb_build_object('at',s.created_at,'action','Issued','actor',case when p_manage then creator.student_id end))
      ||coalesce(p.timeline,'[]')||coalesce((select jsonb_agg(jsonb_build_object('at',h.at,'action',h.action,
        'actor',case when p_manage then hu.student_id end,'note',case when p_manage and p_actor<>s.user_id then h.note end) order by h.seq)
        from atenza_finance.sanction_history h left join public.users hu on hu.id=h.actor where h.sanction=s.id),'[]')
    ) order by s.id),'[]') into result
  from page s join public.events e on e.org_id=p_org and e.event_id=s.event_id
  join public.users u on u.id=s.user_id left join public.users creator on creator.id=s.created_by
  left join payments p on p.debt=s.sanction_id
  left join public.attendance_summary a on a.org_id=p_org and a.student_id=s.student_id and a.event_id=s.event_id
  left join atenza_reviews.extensions ext on ext.org_id=p_org and ext.event_id=s.event_id
  left join lateral (select * from atenza_reviews.cases r where r.org_id=p_org and r.student_id=s.student_id
    and r.event_id=s.event_id order by r.finance_pending desc,r.created desc limit 1) c on true;
  return jsonb_build_object('access',access_level,'until',boundary,'expected',expected,'rows',result);
end $$;

-- Authorize against the latest state. Payments are posted by the existing Worker
-- with this exact actor-specific journal revision and its independent role checks.
create or replace function public.sanction_action(p_org int,p_actor int,p_id int,p_action text,p_expected jsonb,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  access_level text;
  s public.sanctions%rowtype;
  item jsonb; book jsonb; command jsonb; outcome text;
  note text:=btrim(coalesce(p_note,''));
  paid int; due int; needs boolean; exempt boolean;
begin
  perform pg_advisory_xact_lock(28001,p_org);
  access_level:=atenza_finance.sanction_access(p_org,p_actor);
  if access_level not in ('treasury','audit') then raise exception 'Finance role required'; end if;
  select * into strict s from public.sanctions where id=p_id and org_id=p_org for update;
  if s.user_id=p_actor then raise exception 'Independent officer required'; end if;
  item:=public.sanction_page(p_org,p_actor,true,p_id-1,p_id)->'rows'->0;
  if item is null or p_expected is distinct from jsonb_build_object('status',s.status,'paid',item->'paidCents',
      'waived',item->'waivedCents','version',item->'reviewVersion','case',item->'review','source',item->'source',
      'exempt',item->'exempt','amount',s.amount,'resolution',s.resolution) then
    raise exception 'Sanction changed' using errcode='40001';
  end if;
  if (item->>'locked')::boolean then raise exception 'Resolve pending ledger items first'; end if;
  if length(note)>500 or (p_action<>'pay' and length(note)<3) then raise exception 'Reason required'; end if;
  paid:=(item->>'paidCents')::int;
  due:=round(s.amount*100)-paid-(item->>'waivedCents')::int;
  needs:=(item->>'needsReview')::boolean;
  exempt:=(item->>'exempt')::boolean;
  if p_action in ('pay','reverse','refund') then
    if access_level<>'treasury' or s.resolution is not null then raise exception 'Treasurer required'; end if;
    if p_action='pay' then
      if due<=0 or needs or (item->>'cancelled')::boolean or item->>'caseState' in ('submitted','reviewing') then
        raise exception 'Payment unavailable';
      end if;
      command:=jsonb_build_object('action','cash','student',s.student_id,'debt',s.sanction_id,'cents',due,'note',note);
    else
      if paid<=0 or item->>'source' is null or (p_action='refund') is distinct from (needs and exempt)
        then raise exception 'Review adjustment in finance desk'; end if;
      command:=jsonb_build_object('action',p_action,'parent',item->>'source','note',note);
    end if;
    book:=public.finance_journal(auth.uid(),p_org,null,null,null);
    return jsonb_build_object('revision',book->>'revision','command',command);
  end if;
  if not needs then raise exception 'No pending reconciliation'; end if;
  if exempt and s.resolution is null then
    if paid>0 and not s.legacy_settled then raise exception 'Complete refund in finance desk first'; end if;
    outcome:=case when s.legacy_settled or (item->>'refundedCents')::int>0 then 'refunded' else 'waived' end;
    if p_action is distinct from outcome then raise exception 'Confirm the required resolution'; end if;
    update public.sanctions set resolution=outcome where id=s.id;
  elsif p_action is distinct from 'reconcile' then raise exception 'Confirm reconciliation';
  end if;
  insert into atenza_finance.sanction_history(sanction,actor,action,note) values(s.id,p_actor,p_action,note);
  perform public.attendance_cases(p_org,s.event_id,'reconciled',jsonb_build_object(
    'actor',p_actor,'id',item->>'review','version',item->'reviewVersion','note',note));
  insert into public.audit_logs(org_id,user_id,action,details) values(p_org,p_actor,'sanction_resolution',s.sanction_id||': '||p_action);
  return jsonb_build_object('resolved',true);
end $$;
revoke all on function public.sanction_generation(int,int,text,text),public.sanction_page(int,int,boolean,int,int),
  public.sanction_action(int,int,int,text,jsonb,text) from public,anon;
grant execute on function public.sanction_generation(int,int,text,text),public.sanction_page(int,int,boolean,int,int),
  public.sanction_action(int,int,int,text,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
