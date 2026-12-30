import type { SupabaseClient } from '@supabase/supabase-js'
import { manilaDate } from '../../lib/attendanceDate'
import { supabase } from '../../lib/supabase'
import type { AttendanceEvent, AttendanceRecord } from '../../lib/types'

export type RecentScanRow = Pick<
  AttendanceRecord,
  'id' | 'student_id' | 'student_name' | 'section' | 'session_type' | 'scan_time' | 'status'
>

export type ScannerEvent = Pick<
  AttendanceEvent,
  'id' | 'event_id' | 'event_name' | 'event_date' | 'verify_identity' | 'station_names'
>

export type ScannerEventsResult =
  | {
      ok: true
      events: ScannerEvent[]
      selected: ScannerEvent | null
      missingSelected: boolean
    }
  | {
      ok: false
      error: string
    }

export type RecentScansResult =
  | { ok: true; rows: RecentScanRow[] }
  | { ok: false; error: string }

export async function loadScannerEvents(
  orgId: number,
  selectedEventId: string,
  client: SupabaseClient = supabase,
): Promise<ScannerEventsResult> {
  try {
    const events: ScannerEvent[] = []
    const pageSize = 100
    for (;;) {
      const query = client
        .from('events')
        .select('id,event_id,event_name,event_date,verify_identity,station_names')
        .eq('org_id', orgId)
        .not('status', 'in', '(completed,cancelled)')
        .order('id')
        .limit(pageSize)
      const last = events.at(-1)
      if (last) { query.gt('id', last.id) }
      const { data, error } = await query.returns<ScannerEvent[]>()
      if (error || !data) {
        return { ok: false, error: 'Cannot load events. Reconnect and reload.' }
      }
      events.push(...data)
      if (data.length < pageSize) { break }
    }

    // Show today and upcoming dates first, then older open events, newest first.
    const today = manilaDate()
    events.sort((a, b) => {
      const past = a.event_date < today
      if (past !== (b.event_date < today)) { return past ? 1 : -1 }
      return past ? b.event_date.localeCompare(a.event_date) : a.event_date.localeCompare(b.event_date)
    })
    const selected = events.find((event) => event.event_id === selectedEventId) ?? null

    return {
      ok: true,
      events,
      selected,
      missingSelected: Boolean(selectedEventId && !selected),
    }
  } catch {
    return { ok: false, error: 'Cannot load events. Reconnect and reload.' }
  }
}

export async function loadRecentScans(
  orgId: number,
  eventId: string,
  officerId: number,
  isAdminUser: boolean,
  client: SupabaseClient = supabase,
): Promise<RecentScansResult> {
  try {
    let query = client
      .from('attendance')
      .select('id,student_id,student_name,section,session_type,scan_time,status')
      .eq('org_id', orgId)
      .eq('event_id', eventId)

    if (!isAdminUser) {
      query = query.eq('scanned_by', officerId)
    }

    const { data, error } = await query
      .order('scan_time', { ascending: false })
      .limit(20)
      .returns<RecentScanRow[]>()

    if (error) {
      return { ok: false, error: 'Scan history could not refresh. Check your connection.' }
    }
    return { ok: true, rows: data ?? [] }
  } catch {
    return { ok: false, error: 'Scan history could not refresh. Check your connection.' }
  }
}
