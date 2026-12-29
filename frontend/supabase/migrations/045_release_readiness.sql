-- 045. Apply after 044. No historical migration is attested by this migration.
begin;
create schema if not exists atenza_release;
revoke all on schema atenza_release from public, anon, authenticated;
create table if not exists atenza_release.registry (
  migration text primary key,
  ordinal integer unique not null,
  prerequisite text,
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz,
  verified_at timestamptz not null default now(),
  evidence text not null check(evidence in ('baseline','applied')),
  checks jsonb not null
);
alter table atenza_release.registry enable row level security;
revoke all on atenza_release.registry from public,anon,authenticated;

-- The CLI runs this same catalog query independently of the installed functions.
create or replace function atenza_release.inventory() returns jsonb
language sql stable security definer set search_path=pg_catalog as $inventory$
with relations as (
  select c.*,n.nspname||'.'||c.relname as label
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','atenza_reviews','atenza_private','atenza_finance','atenza_release')
    and c.relkind in ('r','p','v','m')
    and not exists(select from pg_depend d where d.classid='pg_class'::regclass and d.objid=c.oid and d.deptype='e')
), objects(key,definition) as (
  select 'table:'||label,jsonb_build_array(relkind,relrowsecurity,relforcerowsecurity,
    (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity)
      order by a.attname collate "C") from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
    case when relkind in ('v','m') then pg_get_viewdef(c.oid) end)
  from relations c
  union all
  select 'permissions:'||label,jsonb_agg(jsonb_build_array(r.role,
    has_table_privilege(r.role,c.oid,'SELECT'),has_table_privilege(r.role,c.oid,'INSERT'),
    has_table_privilege(r.role,c.oid,'UPDATE'),has_table_privilege(r.role,c.oid,'DELETE'),
    has_table_privilege(r.role,c.oid,'TRUNCATE'),has_table_privilege(r.role,c.oid,'TRIGGER'),
    (select jsonb_agg(jsonb_build_array(attname,has_column_privilege(r.role,c.oid,attnum,'SELECT'),
      has_column_privilege(r.role,c.oid,attnum,'INSERT'),has_column_privilege(r.role,c.oid,attnum,'UPDATE'))
      order by attname collate "C") from pg_attribute where attrelid=c.oid and attnum>0 and not attisdropped))
    order by r.role)
  from relations c cross join (values ('anon'::name),('authenticated'::name)) r(role) group by label
  union all
  select 'column:'||label||'.'||a.attname,jsonb_build_array(format_type(a.atttypid,a.atttypmod),
    a.attnotnull,a.attidentity,pg_get_expr(d.adbin,d.adrelid))
    from relations c join pg_attribute a on a.attrelid=c.oid
    left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
    where a.attnum>0 and not a.attisdropped
  union all
  select 'constraint:'||label||'.'||k.conname,jsonb_build_array(pg_get_constraintdef(k.oid),k.convalidated)
    from relations c join pg_constraint k on k.conrelid=c.oid where k.contype in ('f','c','p','u','x')
  union all
  select 'policy:'||label||'.'||polname,jsonb_build_array(polcmd,polpermissive,
    (select jsonb_agg(case when x=0 then 'public' else pg_get_userbyid(x)::text end order by 1::int)
      from unnest(polroles) x),pg_get_expr(polqual,polrelid),pg_get_expr(polwithcheck,polrelid))
    from pg_policy join relations on relations.oid=polrelid
  union all
  select 'index:'||label||'.'||i.relname,jsonb_build_array(pg_get_indexdef(i.oid),indisvalid,indisready)
    from pg_index join relations c on c.oid=indrelid join pg_class i on i.oid=indexrelid
  union all
  select 'trigger:'||n.nspname||'.'||c.relname||'.'||t.tgname,jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled)
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where not t.tgisinternal and (c.oid in (select oid from relations) or
      (n.nspname='auth' and c.relname='users' and t.tgname='atenza_finish_org_admin'))
  union all
  select part.kind||n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')',
    case when part.kind='function:' then jsonb_build_array(replace(pg_get_functiondef(p.oid),chr(13),'')) else jsonb_build_array(has_function_privilege('anon',p.oid,'EXECUTE'),
      has_function_privilege('authenticated',p.oid,'EXECUTE'),has_function_privilege('service_role',p.oid,'EXECUTE')) end
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join (values ('function:'),('execute:')) part(kind)
    where n.nspname in ('public','atenza_reviews','atenza_private','atenza_finance','atenza_release')
      and p.prokind in ('f','p') and not exists(select from pg_depend d
        where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
)
select coalesce(jsonb_object_agg(key,encode(sha256(convert_to(definition::text,'UTF8')),'hex')),'{}') from objects
$inventory$;
revoke all on function atenza_release.inventory() from public,anon,authenticated;

-- Only a separately provisioned reader gets access. No grants on application data.
create or replace function atenza_release.records() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(r)-'applied_at'-'verified_at'-'evidence' order by ordinal),'[]')
  from atenza_release.registry r
$$;
revoke all on function atenza_release.records() from public,anon,authenticated;

create or replace function public.release_readiness() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actual jsonb; expected jsonb; coverage jsonb; extra int;
begin
  if not exists(select from public.users where auth_user_id=auth.uid()::text and is_active=1 and is_super_admin)
    then raise exception 'Active platform administrator required'; end if;
  actual:=atenza_release.inventory();
  select coalesce(jsonb_object_agg(k,v),'{}') into expected from atenza_release.registry r,
    lateral jsonb_each(r.checks) e(k,v);
  select count(*) into extra from jsonb_object_keys(actual) k where not expected ? k;
  select coalesce(jsonb_agg(jsonb_build_object('migration',migration,'requires',prerequisite,
    'checksum',checksum,'verified',verified_at,'evidence',evidence,'failures',
    (select count(*) from jsonb_each(checks) e where actual->e.key is distinct from e.value))
    order by ordinal),'[]') into coverage from atenza_release.registry;
  return jsonb_build_object('coverage',coverage,'unexpected',extra,'checked',statement_timestamp());
end $$;
revoke all on function public.release_readiness() from public,anon;
grant execute on function public.release_readiness() to authenticated;
commit;
