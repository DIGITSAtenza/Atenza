import { supabase } from '../../lib/supabase'
import type { Page, Scope, Sanction } from './types'

export async function request<T>(scope: Scope, name: string, params: object, signal: AbortSignal) {
  signal.throwIfAborted()
  const { data, error } = await supabase.rpc(name, {
    p_org: scope.org, p_actor: scope.actor, ...params,
  }).abortSignal(signal).single<T>()
  signal.throwIfAborted()
  if (error || !data) {
    if (error?.code === '40001') { throw new Error('Records changed. Refresh and review the latest details before confirming.') }
    if (/required|permission|account/i.test(error?.message ?? '')) { throw new Error('Check your organization, permissions and event eligibility.') }
    throw new Error('Could not confirm the request. Refresh and check the records before retrying.')
  }
  return data
}

export async function collect(fetch: (after:number, until:number | null) => Promise<Page>, signal: AbortSignal) {
  const rows: Sanction[] = []
  let after = 0
  let page = await fetch(0,null)
  const { until, expected, access } = page
  const changed = 'Sanctions changed during loading. Refresh to retrieve the complete list.'
  for (;;) {
    signal.throwIfAborted()
    if (page.access !== access || expected === null || until !== page.until) { throw new Error(changed) }
    for (const row of page.rows) {
      if (!until || row.id <= after || row.id > until) { throw new Error(changed) }
      rows.push(row)
      after = row.id
    }
    if (rows.length === expected && after === (until ?? 0)) { return { rows: rows.reverse(), access } }
    if (!page.rows.length || rows.length >= expected || after === until) { throw new Error(changed) }
    page = await fetch(after,until)
  }
}

export function loadSanctions(scope: Scope, signal: AbortSignal) {
  return collect((after,until) => request<Page>(scope,'sanction_page',{
    p_manage:scope.manage, p_after:after, p_until:until,
  },signal), signal)
}
