begin;

-- Take the same organization lock as membership administration before checking eligibility.
create or replace function public.switch_org(p_org_id integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor integer;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  perform 1 from public.organizations where id = p_org_id and is_active for share;
  if not found then raise exception 'Workspace unavailable'; end if;
  select id into actor from public.users
    where auth_user_id = auth.uid()::text and is_active = 1 for update;
  if actor is null then raise exception 'Active account required'; end if;
  perform 1 from public.memberships
    where user_id = actor and org_id = p_org_id and status = 'active' for share;
  if not found then raise exception 'Workspace unavailable'; end if;
  update public.users set org_id = p_org_id, updated_at = now()::text
    where id = actor and org_id is distinct from p_org_id;
  return jsonb_build_object('switched', true, 'org_id', p_org_id);
end $$;

create or replace function public.list_my_organizations()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'name', o.name, 'slug', o.slug, 'is_active', o.is_active,
    'is_admin', m.is_admin, 'current', o.id = u.org_id
  ) order by o.name, o.id), '[]'::jsonb)
  from public.users u
  join public.memberships m on m.user_id = u.id and m.status = 'active'
  join public.organizations o on o.id = m.org_id
  where u.auth_user_id = auth.uid()::text and u.is_active = 1;
$$;

revoke all on function public.switch_org(integer), public.list_my_organizations() from public, anon;
grant execute on function public.switch_org(integer), public.list_my_organizations() to authenticated;
notify pgrst, 'reload schema';
commit;
