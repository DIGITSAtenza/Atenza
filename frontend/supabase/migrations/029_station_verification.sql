-- Apply after 025 in staging. Preserve record_scan as the only SPA scan writer.
begin;
alter table public.events add column if not exists verify_identity boolean not null default false;
alter table public.events add column if not exists completed_at timestamptz;

create or replace function public.capture_completion_date() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status='completed' and old.status is distinct from 'completed' then
    new.completed_at := now();
  else
    new.completed_at := old.completed_at;
  end if;
  return new;
end $$;
drop trigger if exists event_completion_date on public.events;
create trigger event_completion_date before update on public.events
  for each row execute function public.capture_completion_date();

create or replace function public.set_event_verification(p_org integer,p_event text,p_verify boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor integer := public.current_profile_id();
begin
  if auth.uid() is null or actor is null or p_org is distinct from public.current_org_id()
    or public.is_member_of_org(actor,p_org) is not true or public.can_create_events() is not true then
    raise exception 'Event manager required';
  end if;
  update public.events set verify_identity=p_verify where org_id=p_org and event_id=p_event;
  if not found then raise exception 'Event unavailable'; end if;
  insert into public.audit_logs(user_id,org_id,action,details) values(actor,p_org,'event_verification',
    jsonb_build_object('event',p_event,'verify',p_verify)::text);
end $$;
revoke all on function public.set_event_verification(integer,text,boolean) from public,anon;
grant execute on function public.set_event_verification(integer,text,boolean) to authenticated;

-- New captures can supply scanner metadata in p_note. Review decisions still use
-- the original plain-text note. Preserve duplicate replay before the mode check.
do $migration$
declare
  body text := pg_get_functiondef('public.record_scan(text,text,text,text,uuid,integer,integer,text,text)'::regprocedure);
  anchor text := 'if sid is null and ev.status=''completed'' then';
  audit text := '''decision'',p_decision,''outcome'',outcome';
begin
  if position('Identity confirmation required' in body)>0 then return; end if;
  if position(anchor in body)=0 or position(audit in body)=0 or position('AT401' in body)=0 then
    raise exception 'Expected record_scan from migrations 021 and 025';
  end if;
  body := replace(body,anchor,$check$
    if p_decision is null then
      if ev.verify_identity and (p_note::jsonb->'identity_confirmed') is distinct from 'true'::jsonb then
        raise exception 'Identity confirmation required. Refresh the station and verify the student.' using errcode='AT401';
      end if;
      if p_note is not null and (length(p_note)>1024 or jsonb_typeof(p_note::jsonb)<>'object'
        or (p_note::jsonb ? 'manual_reason' and coalesce(length(btrim(p_note::jsonb->>'manual_reason')),0) not between 3 and 200)) then
        raise exception 'Invalid capture details' using errcode='AT401';
      end if;
    end if;
    $check$ || anchor);
  body := replace(body,audit,audit || $fields$,
      'manual_reason',case when p_decision is null then p_note::jsonb->>'manual_reason' end,
      'identity_confirmed',case when p_decision is null then p_note::jsonb->'identity_confirmed' end$fields$);
  execute body;
end $migration$;
commit;
