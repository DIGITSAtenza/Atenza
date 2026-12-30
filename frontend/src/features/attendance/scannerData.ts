import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { AttendanceEvent, AttendanceRecord } from '../../lib/types'

export type RecentScanRow = Pick<
  AttendanceRecord,
  'id' | 'student_id' | 'student_name' | 'section' | 'session_type' | 'scan_time' | 'status'
>

export type ScannerEventsResult =
  | {
      ok: true
      events: AttendanceEvent[]
      selected: AttendanceEvent | null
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
    const { data, error } = await client
      .from('events')
      .select('*')
      .eq('org_id', orgId)
      .not('status', 'in', '(completed,cancelled)')
      .order('event_date', { ascending: false })
      .limit(50)
      .returns<AttendanceEvent[]>()

    if (error) {
      return { ok: false, error: 'Cannot load events. Reconnect and reload.' }
    }

    const events = [...(data ?? [])]
    let selected = selectedEventId
      ? events.find((event) => event.event_id === selectedEventId) ?? null
      : null

    if (selectedEventId && !selected && events.length === 50) {
      const lookup = await client
        .from('events')
        .select('*')
        .eq('org_id', orgId)
        .eq('event_id', selectedEventId)
        .not('status', 'in', '(completed,cancelled)')
        .maybeSingle<AttendanceEvent>()

      if (lookup.error) {
        return { ok: false, error: 'Cannot check the saved event. Reconnect and retry.' }
      }
      if (lookup.data) {
        selected = lookup.data
        events.push(lookup.data)
      }
    }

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
