-- Staging only. Worker resolves the authenticated caller and applies ledger rules.
begin;
create table if not exists atenza_finance.journal(
  seq bigint generated always as identity primary key,
  org_id integer not null references public.organizations,
  request_id uuid not null,
  actor integer not null references public.users,
  entries jsonb not null,
  recorded_at timestamptz not null default now(),
  unique(org_id,request_id)
);
create index if not exists journal_org_sequence on atenza_finance.journal(org_id,seq);
alter table atenza_finance.journal enable row level security;
revoke all on atenza_finance.journal from public,anon,authenticated;
-- Preserve historical settlements without counting them as receipts.
alter table public.sanctions add column if not exists legacy_settled boolean;
update public.sanctions set legacy_settled=(status='paid') where legacy_settled is null;
alter table public.sanctions alter column legacy_settled set default false;
alter table public.sanctions alter column legacy_settled set not null;
revoke update,insert,delete on public.sanctions from authenticated,anon;
create or replace function atenza_finance.keep_sanction() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Archive the record instead of removing financial history.'; end $$;
drop trigger if exists preserve_sanction on public.sanctions;
create trigger preserve_sanction before delete on public.sanctions for each row execute function atenza_finance.keep_sanction();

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
    'periods',array(select year_start||' '||term from atenza_finance.periods where org_id=p_org order by starts desc),
    'open',array(select p.year_start||' '||p.term from atenza_finance.periods p where p.org_id=p_org and
      (p.term='summer' or exists(select from atenza_finance.campaigns c where c.period_id=p.id and c.kind='membership')) order by p.starts),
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
grant usage on schema atenza_finance to service_role;
grant select on atenza_finance.periods,atenza_finance.campaigns,atenza_finance.enrollments,atenza_finance.assessments,atenza_finance.eligible,atenza_finance.journal to service_role;
grant insert on atenza_finance.journal to service_role;
grant update(status) on public.sanctions to service_role;
grant insert on public.notifications to service_role;
commit;
