begin;
alter table public.report_exports
  alter column content drop not null,
  add column if not exists report_kind text,
  add column if not exists report_format text,
  add column if not exists record_count integer;

create or replace function public.can_export_attendance(p_org integer)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.users u join public.memberships m on m.user_id=u.id and m.org_id=u.org_id
    join public.organizations o on o.id=m.org_id
    where u.auth_user_id=auth.uid()::text and u.is_active=1 and u.org_id=p_org
      and m.status='active' and o.is_active and (m.is_admin or exists (
        select from public.officer_roles r where r.user_id=u.id and r.org_id=p_org and r.is_active=1
          and r.role in ('President','Vice President','PIO','Deputy PIO',
            'Secretary','Deputy Secretary','Treasurer','Deputy Treasurer','Auditor','Deputy Auditor')
      ))
  )
$$;
revoke all on function public.can_export_attendance(integer) from public,anon;
grant execute on function public.can_export_attendance(integer) to authenticated;
drop policy if exists exports_select on public.report_exports;
create policy exports_select on public.report_exports for select to authenticated
  using (public.can_export_attendance(org_id));
grant select on public.report_exports to authenticated;
revoke insert,update,delete on public.report_exports from public,anon,authenticated;

-- Each request rechecks the actor. Capture the last eligible ID and count together.
create or replace function public.attendance_report_page(
  p_org integer,p_actor integer,p_kind text,p_event text,p_after integer,p_until integer
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  boundary integer := p_until;
  expected bigint;
  items jsonb;
  title text;
  org_name text;
  logo text;
begin
  if p_actor is distinct from public.current_profile_id() or not public.can_export_attendance(p_org) then
    raise exception 'Reporting access required';
  end if;
  if p_event is not null then
    select event_name into title from public.events where org_id=p_org and event_id=p_event;
    if not found then raise exception 'Event unavailable'; end if;
  end if;
  select o.name,to_jsonb(o)->>'logo_url' into org_name,logo from public.organizations o where o.id=p_org;
  if p_kind='attendance' then
    if boundary is null then
      select max(id),count(*) into boundary,expected from public.attendance
        where org_id=p_org and (p_event is null or event_id=p_event);
    end if;
    select jsonb_agg(x order by x.id) into items from (
      select a.id,jsonb_build_array(a.attendance_date,a.scan_time,a.student_name,a.section,
        coalesce(e.event_name,a.event_id),a.session_type,a.status) cells
      from public.attendance a left join public.events e on e.org_id=p_org and e.event_id=a.event_id
      where a.org_id=p_org and (p_event is null or a.event_id=p_event)
        and a.id>p_after and a.id<=boundary order by a.id limit 500
    ) x;
  elsif p_kind='summary' and p_event is not null then
    if boundary is null then
      select max(id),count(*) into boundary,expected from public.attendance_summary
        where org_id=p_org and event_id=p_event;
    end if;
    select jsonb_agg(x order by x.id) into items from (
      select s.id,jsonb_build_array(s.student_id,concat_ws(', ',u.last_name,u.first_name),u.section,
        s.am_status,s.am_time_in,s.am_time_out,s.pm_status,s.pm_time_in,s.pm_time_out,s.overall_status) cells
      from public.attendance_summary s left join public.users u on u.student_id=s.student_id and u.org_id=p_org
      where s.org_id=p_org and s.event_id=p_event and s.id>p_after and s.id<=boundary order by s.id limit 500
    ) x;
  elsif p_kind='analytics' and p_event is null then
    if boundary is null then
      select max(id),count(*) into boundary,expected from public.events where org_id=p_org;
    end if;
    select jsonb_agg(x order by x.id) into items from (
      select e.id,jsonb_build_array(e.event_name,e.event_id,e.event_date,count(a.id),
        count(*) filter(where a.status='Present'),count(*) filter(where a.status='Late')) cells
      from (select id,event_id,event_name,event_date from public.events where org_id=p_org
        and id>p_after and id<=boundary order by id limit 500) e
      left join public.attendance a on a.org_id=p_org and a.event_id=e.event_id
      group by e.id,e.event_name,e.event_id,e.event_date
    ) x;
  else raise exception 'Invalid report'; end if;
  return jsonb_build_object('until',boundary,'expected',expected,'rows',coalesce(items,'[]'::jsonb),
    'organization',org_name,'logo',logo,'event',title);
end $$;
revoke all on function public.attendance_report_page(integer,integer,text,text,integer,integer) from public,anon;
grant execute on function public.attendance_report_page(integer,integer,text,text,integer,integer) to authenticated;

create or replace function public.record_attendance_export(
  p_org integer,p_actor integer,p_kind text,p_event text,p_format text,p_filename text,p_count integer,p_bytes integer
) returns void language plpgsql security definer set search_path='' as $$
begin
  if p_actor is distinct from public.current_profile_id() or not public.can_export_attendance(p_org) then
    raise exception 'Reporting access required';
  end if;
  if p_kind is null or p_kind not in ('attendance','summary','analytics')
    or p_format is null or p_format not in ('csv','pdf') or coalesce(p_count,0)<1
    or (p_kind='summary' and p_event is null) or (p_kind='analytics' and p_event is not null)
    or (p_event is not null and not exists(select from public.events where event_id=p_event and org_id=p_org))
    then raise exception 'Invalid report'; end if;
  insert into public.report_exports(org_id,generated_by,event_id,filename,mime_type,size_bytes,report_kind,report_format,record_count)
  values(p_org,p_actor,p_event,p_filename,case when p_format='csv' then 'text/csv' else 'application/pdf' end,
    p_bytes,case when p_kind='attendance' and p_event is not null then 'event' else p_kind end,p_format,p_count);
end $$;
revoke all on function public.record_attendance_export(integer,integer,text,text,text,text,integer,integer) from public,anon;
grant execute on function public.record_attendance_export(integer,integer,text,text,text,text,integer,integer) to authenticated;
notify pgrst,'reload schema';
commit;
