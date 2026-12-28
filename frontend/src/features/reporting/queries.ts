import { supabase } from '../../lib/supabase'
import type { Page, Request, Scope } from './types'

export async function collectPages(
  fetchPage: (after: number, until: number | null) => Promise<Page>,
  signal: AbortSignal, progress: (count: number) => void,
) {
  let cursor = 0
  const result = await fetchPage(cursor, null)
  const { expected, until } = result
  const rows: Page['rows'] = []
  let page = result
  const changed = 'Report data changed. Please retry.'
  for (;;) {
    signal.throwIfAborted()
    if (expected === null || page.until !== until) { throw new Error(changed) }
    for (const row of page.rows) {
      if (!until || row.id <= cursor || row.id > until) { throw new Error(changed) }
      cursor = row.id
      rows.push(row)
    }
    signal.throwIfAborted()
    progress(rows.length)
    if (rows.length === expected && cursor === (until ?? 0)) { return { ...result, rows } }
    if (!page.rows.length || rows.length >= expected || cursor === until) { throw new Error(changed) }
    signal.throwIfAborted()
    page = await fetchPage(cursor, until)
  }
}

export function queryReport(scope: Scope, request: Request, signal: AbortSignal, progress: (count: number) => void) {
  return collectPages(async (after, until) => {
    const { data, error } = await supabase.rpc('attendance_report_page', {
      p_org: scope.org, p_actor: scope.actor, p_event: request.eventId ?? null,
      p_kind: request.kind, p_after: after, p_until: until,
    }).abortSignal(signal).single<Page>()
    if (error || !data) { throw new Error('Could not retrieve the complete report.') }
    return data
  }, signal, progress)
}
