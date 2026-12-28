-- Staging after 028–033. Non-DIGITS organizations do not issue the DIGITS membership
-- fee campaign, so their semesters are eligible for clearance finalization without one.
begin;
do $migration$
declare
  body text;
  anchor text;
  old_anchor text;
  updated_anchor text;
begin
  body := pg_get_functiondef('public.finance_journal(uuid,int,uuid,text,jsonb)'::regprocedure);
  anchor := '(p.term=''summer'' or exists(select from atenza_finance.campaigns c where c.period_id=p.id and c.kind=''membership''))';
  old_anchor := '(exists(select from public.organizations o where o.id=p_org and o.slug<>''digits'') or p.term=''summer'' or exists(select from atenza_finance.campaigns c where c.period_id=p.id and c.kind=''membership''))';
  updated_anchor := '((exists(select from public.organizations o where o.id=p_org and o.slug<>''digits'') and p.starts<=(now() at time zone ''Asia/Manila'')::date) or p.term=''summer'' or exists(select from atenza_finance.campaigns c where c.period_id=p.id and c.kind=''membership''))';
  if position(updated_anchor in body)=0 then
    if position(old_anchor in body)>0 then
      execute replace(body, old_anchor, updated_anchor);
    elsif position(anchor in body)>0 then
    execute replace(
      body,
      anchor,
        updated_anchor
    );
    else
      raise exception 'Expected finance_journal after migration 028';
    end if;
  end if;
end $migration$;
commit;
