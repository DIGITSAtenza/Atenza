import type { SupabaseClient } from '@supabase/supabase-js'
import { manilaDate } from '../../lib/attendanceDate'
import { supabase } from '../../lib/supabase'
import { loadManagementEvents } from '../events/management'
import type { ManagementEvent } from '../events/management'
import { recentReports } from '../reporting/history'
import type { SavedReport } from '../reporting/history'

export interface ArchivedEvent {
  event_id: string
  event_name: string
  event_date: string
  venue: string | null
  status: string
  has_am_session: number | boolean | null
  has_pm_session: number | boolean | null
}

export interface ManagementSnapshot {
  events: ManagementEvent[] | null
  eventsError: string | null
  todayAttendance: number | null
  todayError: string | null
  savedReports: SavedReport[]
  reportsError: string | null
  moreHistory: boolean
}

export interface ArchiveSnapshot {
  events: ArchivedEvent[]
  error: string | null
}

export async function loadTodayAttendanceCount(
  orgId: number,
  today = manilaDate(),
  client: SupabaseClient = supabase,
): Promise<{ count: number | null; error: string | null }> {
  try {
    const res = await client
      .from('attendance')
      .select('id', { count: 'exact', head: true })
      .eq('org_id', orgId)
      .eq('attendance_date', today)
    if (res.error) {
      return { count: null, error: 'Could not load today’s attendance count.' }
    }
    return { count: res.count ?? 0, error: null }
  } catch {
    return { count: null, error: 'Could not load today’s attendance count.' }
  }
}

export type ReportsPageLoader = (
  org: number,
  before?: number,
) => PromiseLike<{ data: SavedReport[] | null; error: { message?: string } | null }>

export async function loadManagementCenterData(
  orgId: number,
  deps: {
    loadEvents?: typeof loadManagementEvents
    loadToday?: typeof loadTodayAttendanceCount
    loadReports?: ReportsPageLoader
    today?: string
    client?: SupabaseClient
  } = {},
): Promise<ManagementSnapshot> {
  const loadEventsFn = deps.loadEvents ?? loadManagementEvents
  const loadTodayFn = deps.loadToday ?? loadTodayAttendanceCount
  const loadReportsFn = deps.loadReports ?? recentReports
  const today = deps.today ?? manilaDate()
  const client = deps.client ?? supabase

  const [eventsRes, todayRes, reportsRes] = await Promise.all([
    Promise.resolve(loadEventsFn(orgId)).catch((error: unknown) => ({
      data: null,
      error: { message: error instanceof Error ? error.message : 'Could not load events.' },
    })),
    loadTodayFn(orgId, today, client),
    Promise.resolve(loadReportsFn(orgId)).catch(() => ({
      data: null,
      error: { message: 'Could not load export history.' },
    })),
  ])

  const reports = reportsRes.data ?? []
  return {
    events: eventsRes.error ? null : (eventsRes.data ?? []),
    eventsError: eventsRes.error ? 'Could not load upcoming events. Please try again.' : null,
    todayAttendance: todayRes.count,
    todayError: todayRes.error,
    savedReports: reports,
    reportsError: reportsRes.error ? 'Could not load export history.' : null,
    moreHistory: !reportsRes.error && reports.length === 10,
  }
}

export async function loadArchivedEvents(
  orgId: number,
  client: SupabaseClient = supabase,
): Promise<ArchiveSnapshot> {
  try {
    const { data, error } = await client
      .from('events')
      .select('event_id, event_name, event_date, venue, status, has_am_session, has_pm_session')
      .eq('org_id', orgId)
      .in('status', ['completed', 'cancelled'])
      .order('event_date', { ascending: false })
      .returns<ArchivedEvent[]>()
    if (error) {
      return { events: [], error: 'Could not load archived events. Please try again.' }
    }
    return { events: data ?? [], error: null }
  } catch {
    return { events: [], error: 'Unable to reach the server. Check your connection and try again.' }
  }
}
