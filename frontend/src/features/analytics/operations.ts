import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import { classifyAnalyticsError } from './metrics'
import type { AnalyticsData, AnalyticsResult, SessionEventRow } from './model'

function isAnalyticsData(value: unknown): value is AnalyticsData {
  if (!value || typeof value !== 'object') { return false }
  return (
    'events' in value && Array.isArray(value.events) &&
    'sections' in value && Array.isArray(value.sections) &&
    'daily' in value && Array.isArray(value.daily) &&
    'sessions' in value && Array.isArray(value.sessions) &&
    'is_officer' in value && typeof value.is_officer === 'boolean'
  )
}

export async function loadAttendanceAnalytics(
  orgId: number,
  canReport: boolean,
  client: SupabaseClient = supabase,
): Promise<AnalyticsResult> {
  try {
    const sessionsPromise = canReport
      ? client
          .from('events')
          .select('has_am_session, has_pm_session')
          .eq('org_id', orgId)
          .in('status', ['upcoming', 'active'])
          .returns<SessionEventRow[]>()
      : Promise.resolve(null)

    const [reportRes, sessionsRes] = await Promise.all([
      client.rpc('analytics_data'),
      Promise.resolve(sessionsPromise).catch((error: unknown) => ({
        data: null,
        error: { message: error instanceof Error ? error.message : 'Session lookup failed' },
      })),
    ])

    if (reportRes.error) {
      const classified = classifyAnalyticsError(reportRes.error.message)
      return { ok: false, kind: classified.kind, message: classified.message }
    }
    if (!isAnalyticsData(reportRes.data)) {
      return {
        ok: false,
        kind: 'unknown',
        message: 'Analytics data was incomplete. Please try again.',
      }
    }

    const sessionsUnavailable = Boolean(canReport && (!sessionsRes || sessionsRes.error))
    const sessionEvents =
      !canReport || sessionsUnavailable ? null : (sessionsRes?.data ?? [])

    return {
      ok: true,
      data: reportRes.data,
      sessionEvents,
      sessionsUnavailable,
    }
  } catch (error) {
    const classified = classifyAnalyticsError(error instanceof Error ? error.message : '')
    return { ok: false, kind: classified.kind, message: classified.message }
  }
}
