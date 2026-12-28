import { supabase } from '../../lib/supabase'
import type { AttendanceEvent } from '../../lib/types'

export type ManagementEvent = Pick<AttendanceEvent,
  'id' | 'event_id' | 'event_name' | 'event_date' | 'status' | 'venue' | 'has_am_session' | 'has_pm_session' |
  'am_timein_start' | 'pm_timein_start'>

// The report picker needs closed and past events, including those beyond the first page.
export async function loadManagementEvents(orgId: number, signal?: AbortSignal) {
  const rows: ManagementEvent[] = []
  const size = 200
  for (;;) {
    const query = supabase.from('events')
      .select('id,event_id,event_name,event_date,status,venue,has_am_session,has_pm_session,am_timein_start,pm_timein_start')
      .eq('org_id', orgId).order('event_date', { ascending: false }).order('id', { ascending: false })
      .range(rows.length, rows.length + size - 1)
    const { data, error } = await (signal ? query.abortSignal(signal) : query)
    if (error) { return { data: null, error } }
    rows.push(...data)
    if (data.length < size) { return { data: rows, error: null } }
  }
}
