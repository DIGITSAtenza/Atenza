import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { AttendanceEvent, AttendanceRecord, AttendanceSummary } from '../../lib/types'

export interface StudentRosterEntry {
  student_id: string
  last_name: string
  first_name: string
  section: string
}

export interface EventDetailSnapshot {
  event: AttendanceEvent | null
  eventStatus: 'found' | 'not-found' | 'error'
  eventError: string | null
  records: AttendanceRecord[] | null
  recordsError: string | null
  summaries: AttendanceSummary[] | null
  summariesError: string | null
  roster: Record<string, StudentRosterEntry>
  rosterWarning: string | null
}

export interface LoadEventDetailParams {
  orgId: number
  eventId: string
  actorId: number
  studentId: string
  officer: boolean
  canEditStatus: boolean
}

export const ROSTER_CHUNK_SIZE = 100

export const SESSION_LABELS: Record<string, string> = {
  am_in: 'AM in',
  am_out: 'AM out',
  pm_in: 'PM in',
  pm_out: 'PM out',
}

export function summaryBadgeClass(overall: string | null): string {
  const status = (overall ?? '').toLowerCase()
  if (['present', 'late', 'incomplete', 'absent'].includes(status)) {
    return `status-${status}`
  }
  return 'status-upcoming'
}

export function formatRosterName(
  studentId: string,
  roster: Record<string, StudentRosterEntry>,
): string {
  const entry = roster[studentId]
  return entry ? `${entry.last_name}, ${entry.first_name}` : 'Name unavailable'
}

export function chunkStudentIds(ids: readonly string[], size = ROSTER_CHUNK_SIZE): string[][] {
  const unique: string[] = []
  const seen = new Set<string>()
  for (const raw of ids) {
    const id = raw.trim()
    if (id && !seen.has(id)) {
      seen.add(id)
      unique.push(id)
    }
  }
  const chunks: string[][] = []
  for (let i = 0; i < unique.length; i += size) {
    chunks.push(unique.slice(i, i + size))
  }
  return chunks
}

export function deleteEventErrorMessage(raw: string | null | undefined): string {
  const text = (raw ?? '').trim().toLowerCase()
  if (text.includes('financial or sanction history') || text.includes('sanction') || text.includes('financial')) {
    return 'This event has financial or sanction history and cannot be permanently deleted. Mark it completed or cancelled instead.'
  }
  if (text.includes('admin access required') || text.includes('officer access required') || text.includes('permission denied')) {
    return 'You do not have permission to delete this event.'
  }
  if (text.includes('event not found') || text.includes('not found')) {
    return 'This event was already removed or no longer exists.'
  }
  if (text.includes('failed to fetch') || text.includes('networkerror') || text.includes('network')) {
    return 'Unable to reach the server. Check your connection and try again.'
  }
  return 'Could not delete this event right now. Please try again.'
}

export async function loadEventDetail(
  params: LoadEventDetailParams,
  client: SupabaseClient = supabase,
): Promise<EventDetailSnapshot> {
  const { orgId, eventId, actorId, studentId, officer, canEditStatus } = params

  const eventQuery = client
    .from('events')
    .select('*')
    .eq('org_id', orgId)
    .eq('event_id', eventId)
    .maybeSingle<AttendanceEvent>()

  let scansQuery = client
    .from('attendance')
    .select('*')
    .eq('org_id', orgId)
    .eq('event_id', eventId)
  if (!officer) {
    scansQuery = scansQuery.eq('student_id', studentId)
  } else if (!canEditStatus) {
    scansQuery = scansQuery.eq('scanned_by', actorId)
  }
  const orderedScansQuery = scansQuery
    .order('scan_time', { ascending: true })
    .returns<AttendanceRecord[]>()

  let summaryQuery = client
    .from('attendance_summary')
    .select('*')
    .eq('org_id', orgId)
    .eq('event_id', eventId)
  if (!officer) {
    summaryQuery = summaryQuery.eq('student_id', studentId)
  }
  const typedSummaryQuery = summaryQuery.returns<AttendanceSummary[]>()

  const safeWrap = <T,>(promiseLike: PromiseLike<{ data: T | null; error: { message: string } | null }>) =>
    Promise.resolve(promiseLike).catch((error: unknown) => ({
      data: null,
      error: { message: error instanceof Error ? error.message : 'Network error' },
    }))

  const [eventRes, scansRes, summaryRes] = await Promise.all([
    safeWrap(eventQuery),
    safeWrap(orderedScansQuery),
    safeWrap(typedSummaryQuery),
  ])

  if (eventRes.error) {
    return {
      event: null,
      eventStatus: 'error',
      eventError: 'Could not load this event right now. Check your connection and try again.',
      records: null,
      recordsError: null,
      summaries: null,
      summariesError: null,
      roster: {},
      rosterWarning: null,
    }
  }

  if (!eventRes.data) {
    return {
      event: null,
      eventStatus: 'not-found',
      eventError: 'This event was not found in your current organization.',
      records: null,
      recordsError: null,
      summaries: null,
      summariesError: null,
      roster: {},
      rosterWarning: null,
    }
  }

  const records = scansRes.error ? null : (scansRes.data ?? [])
  const recordsError = scansRes.error
    ? 'Could not load scan history for this event.'
    : null

  const summaries = summaryRes.error ? null : (summaryRes.data ?? [])
  const summariesError = summaryRes.error
    ? 'Could not load attendance summaries for this event.'
    : null

  const roster: Record<string, StudentRosterEntry> = {}
  let rosterWarning: string | null = null

  if (officer && summaries && summaries.length > 0) {
    const chunks = chunkStudentIds(summaries.map((s) => s.student_id))
    const chunkResults = await Promise.all(
      chunks.map((ids) =>
        safeWrap(
          client
            .from('users')
            .select('student_id, last_name, first_name, section')
            .eq('org_id', orgId)
            .in('student_id', ids)
            .returns<StudentRosterEntry[]>(),
        ),
      ),
    )

    let failedChunks = 0
    for (const res of chunkResults) {
      if (res.error) {
        failedChunks += 1
        continue
      }
      for (const user of res.data ?? []) {
        roster[user.student_id] = user
      }
    }
    if (failedChunks > 0) {
      rosterWarning = 'Some student names could not be loaded. Refresh to try again.'
    }
  }

  return {
    event: eventRes.data,
    eventStatus: 'found',
    eventError: null,
    records,
    recordsError,
    summaries,
    summariesError,
    roster,
    rosterWarning,
  }
}

export async function updateEventVerification(
  orgId: number,
  eventId: string,
  verify: boolean,
  client: SupabaseClient = supabase,
): Promise<{ ok: boolean; error: string | null }> {
  try {
    const { error } = await client.rpc('set_event_verification', {
      p_org: orgId,
      p_event: eventId,
      p_verify: verify,
    })
    if (error) {
      return {
        ok: false,
        error: 'Could not change attendance mode. Refresh the event and try again.',
      }
    }
    return { ok: true, error: null }
  } catch {
    return {
      ok: false,
      error: 'Unable to reach the server. Check your connection and try again.',
    }
  }
}

export async function deleteEventPermanently(
  eventId: string,
  client: SupabaseClient = supabase,
): Promise<{ ok: boolean; error: string | null }> {
  try {
    const { error } = await client.rpc('delete_event', { p_event_id: eventId })
    if (error) {
      return { ok: false, error: deleteEventErrorMessage(error.message) }
    }
    return { ok: true, error: null }
  } catch (error) {
    return {
      ok: false,
      error: deleteEventErrorMessage(error instanceof Error ? error.message : ''),
    }
  }
}
