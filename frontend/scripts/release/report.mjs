import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

/** @typedef {{migration:string,ordinal:number,prerequisite:string|null,checksum:string,checks:Record<string,string>}} Entry */
/** @typedef {{actual:Record<string,string>,records:Entry[]}} Evidence */
/** @typedef {{severity:string,migration:string,issue:string,fix:string,blocking:boolean}} Finding */
/** @param {string} name */
const read = (name) =>
  readFileSync(new URL('../../supabase/' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
export function reference() {
  /** @type {Entry[]} */
  const entries = JSON.parse(read('checks/release.json'))
  if (!entries.length) {
    throw new Error('Missing inventory')
  }
  for (const [i, row] of entries.entries()) {
    const source = read(
      (['permissions.sql', 'base.sql'].includes(row.migration) ? 'fresh/' : 'migrations/') + row.migration,
    )
    if (
      row.checksum !== createHash('sha256').update(source).digest('hex') ||
      row.ordinal !== i + 1 ||
      row.prerequisite !== (entries[i - 1]?.migration ?? null)
    ) {
      throw new Error('Inventory mismatch')
    }
  }
  return entries
}
export const inventory = read('migrations/045_release_readiness.sql').split('$inventory$')[1]
export const snapshot = `begin read only;
set local search_path=pg_catalog;
set local statement_timeout='25s';
select jsonb_build_object('actual',(${inventory}),'records',atenza_release.records());
commit;`

export const liveQuery=String.raw`select exists(select from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='atenza_release' and p.proname='records') as installed \gset
\if :installed
${snapshot}
\else
${snapshot.replace('atenza_release.records()', "'[]'::jsonb")}
\endif
`

/** @param {string} text @returns {Evidence} */
export function decode(text) {
  /** @type {Evidence} */
  const parsed = JSON.parse(text)
  if (!Array.isArray(parsed.records) || !parsed.actual || typeof parsed.actual !== 'object') {
    throw new Error('Incomplete evidence')
  }
  return parsed
}

/** @param {Entry[]} entries @param {Evidence} evidence */
export function assess(entries, { actual, records }) {
  /** @type {Finding[]} */
  const findings = []
  const expected = new Set()
  /** @param {string} severity @param {string} migration @param {string} issue @param {string} fix */
  const add = (severity, migration, issue, fix, blocking = true) =>
    findings.push({ severity, migration, issue, fix, blocking })
  for (const [i, row] of entries.entries()) {
    const { migration, prerequisite } = row
    if (!isDeepStrictEqual(records[i], row)) {
      add(
        'High',
        migration,
        'Registry missing or changed',
        'Verify after ' + (prerequisite ?? 'empty schema') + ' before recording evidence',
      )
    }
    /** @type {Map<string,number>} */
    const counts = new Map()
    for (const [key, digest] of Object.entries(row.checks)) {
      expected.add(key)
      if (actual[key] === digest) {
        continue
      }
      const kind = key.split(':')[0]
      const label = (Object.hasOwn(actual, key) ? 'changed ' : 'missing ') + kind
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    for (const [label, n] of counts) {
      const severity = /policy|permissions|execute|function|trigger|table/.test(label)
        ? 'Critical'
        : /index/.test(label)
          ? 'Medium'
          : 'High'
      add(
        severity,
        migration,
        n + ' ' + label,
        'Review ' + migration + ' after ' + (prerequisite ?? 'base setup'),
      )
    }
  }
  if (records.length > entries.length || Object.keys(actual).some((k) => !expected.has(k))) {
    add(
      'High',
      'inventory',
      'Unexpected schema or registry objects',
      'Review unmanaged changes before promotion',
    )
  }
  if (!findings.length) {
    add('Informational', 'inventory', 'All required checks passed', 'No action', false)
  }
  return { ready: !findings.some((f) => f.blocking), steps: entries.length, objects: expected.size, findings }
}

/** @param {Entry[]} entries @param {boolean} applied */
export function baseline(entries, applied) {
  const values = JSON.stringify(entries).replaceAll("'", "''")
  return `begin;
set local search_path=pg_catalog;
lock table atenza_release.registry in exclusive mode;
do $verify$
declare manifest jsonb:='${values}'; live jsonb; row_data jsonb;
begin
  live:=(${inventory});
  if live is distinct from (select jsonb_object_agg(k,v) from jsonb_array_elements(manifest) m,
    lateral jsonb_each(m->'checks') e(k,v)) then raise exception 'Schema drift. No baseline recorded'; end if;
  if exists(select from atenza_release.registry r where not exists(select from jsonb_array_elements(manifest) m
    where m->>'migration'=r.migration and m->>'checksum'=r.checksum)) then raise exception 'Review historical checksum changes'; end if;
  for row_data in select * from jsonb_array_elements(manifest) loop
    insert into atenza_release.registry(migration,ordinal,prerequisite,checksum,checks,evidence,applied_at)
      values(row_data->>'migration',(row_data->>'ordinal')::int,row_data->>'prerequisite',
        row_data->>'checksum',row_data->'checks','${applied ? 'applied' : 'baseline'}',${applied ? 'now()' : 'null'})
      on conflict(migration) do update set checks=excluded.checks,verified_at=now();
  end loop;
end $verify$;
commit;`
}
