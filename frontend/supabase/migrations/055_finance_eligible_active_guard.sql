-- Apply after 054. Require active account and active org membership before
-- issuing new assessments or surfacing voluntary contribution suggestions.
-- Existing materialized rows in atenza_finance.assessments are unaffected.
begin;

create or replace view atenza_finance.eligible with (security_invoker=true) as
select c.org_id,c.period_id,c.id as campaign,n.student,c.kind
from atenza_finance.campaigns c
join atenza_finance.enrollments n on n.org_id=c.org_id and n.period_id=c.period_id
join public.users u on u.id=n.student
join public.memberships m on m.org_id=c.org_id and m.user_id=u.id
left join public.events e on e.org_id=c.org_id and e.event_id=c.event_id
where c.state='approved' and c.effective_on between n.enrolled and n.last_day
  and u.is_active=1 and m.status='active'
  and u.student_id ~ '^[0-9]{7}$'
  and (c.kind='membership' or (e.status<>'cancelled' and e.event_date=c.effective_on::text))
  and (c.audience='everyone' or exists (
    select from public.attendance a where a.org_id=c.org_id and a.event_id=c.event_id
      and a.student_id=u.student_id and a.attendance_date=c.effective_on and a.status in ('Present','Late')
  ));

revoke all on atenza_finance.eligible from public,anon,authenticated;
grant select on atenza_finance.eligible to service_role;

commit;
