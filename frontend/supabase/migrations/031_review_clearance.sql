-- Requires 026–030. Only paper release is held. Payments stay available.
begin;
create or replace function atenza_reviews.release_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists (select from jsonb_array_elements(new.entries) x where x->>'action'='release') then
    perform pg_advisory_xact_lock(28001,new.org_id);
    if exists (
      select from jsonb_array_elements(new.entries) x
      join atenza_reviews.cases c on c.org_id=new.org_id and c.student_id=x->>'student'
      join public.events e on e.org_id=c.org_id and e.event_id=c.event_id
      join atenza_finance.periods p on p.org_id=c.org_id and e.event_date between p.starts::text and p.ends::text
      where x->>'action'='release' and x->>'period'=p.year_start||' '||p.term
        and (c.state in ('submitted','reviewing') or c.finance_pending)
    ) then raise exception 'Pending attendance review. Complete the review before release.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists review_before_release on atenza_finance.journal;
create trigger review_before_release before insert on atenza_finance.journal
  for each row execute function atenza_reviews.release_guard();
commit;
