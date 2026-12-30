import { manilaDate } from '../../lib/attendanceDate'
import type {
  AnalyticsData,
  AnalyticsErrorKind,
  DailyScanPoint,
  EventAnalyticsRow,
  ScanForecast,
  SessionAnalyticsRow,
  SessionEventRow,
} from './model'

const SESSION_ORDER: Record<string, number> = {
  am_in: 0,
  am_out: 1,
  pm_in: 2,
  pm_out: 3,
}

const SESSION_LABELS: Record<string, string> = {
  am_in: 'AM Time In',
  am_out: 'AM Time Out',
  pm_in: 'PM Time In',
  pm_out: 'PM Time Out',
}

export function buildDailySeries(rows: readonly DailyScanPoint[], today = manilaDate()): DailyScanPoint[] {
  const counts = new Map(rows.map((row) => [row.d, Number(row.cnt) || 0]))
  const anchor = Date.parse(`${today}T00:00:00Z`)
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(anchor - (13 - i) * 86_400_000).toISOString().slice(0, 10)
    return { d, cnt: counts.get(d) ?? 0 }
  })
}

export function predictDailyScans(daily: readonly DailyScanPoint[]): ScanForecast | null {
  if (daily.filter((day) => day.cnt > 0).length < 3 || daily.length < 3) {
    return null
  }
  const n = daily.length
  const xs = daily.map((_, i) => i)
  const ys = daily.map((row) => row.cnt)
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my)
    den += (xs[i] - mx) ** 2
  }
  const slope = num / (den || 1)
  const intercept = my - slope * mx
  const next_3 = [1, 2, 3].map((step) => Math.max(0, Math.round(slope * (n - 1 + step) + intercept)))
  const trend = slope > 0.5 ? 'increasing' : slope < -0.5 ? 'decreasing' : 'stable'
  return { trend, next_3 }
}

export function formatSessionLabel(sessionType: string): string {
  return SESSION_LABELS[sessionType] ?? sessionType.replaceAll('_', ' ')
}

export function sortSessionRows(rows: readonly SessionAnalyticsRow[]): SessionAnalyticsRow[] {
  return [...rows].sort((a, b) => {
    const oa = SESSION_ORDER[a.session_type] ?? 99
    const ob = SESSION_ORDER[b.session_type] ?? 99
    return oa - ob || a.session_type.localeCompare(b.session_type)
  })
}

export function summarizeAttendanceAnalytics(
  data: AnalyticsData,
  sessionEvents: readonly SessionEventRow[] | null,
  today = manilaDate(),
) {
  const daily = buildDailySeries(data.daily, today)
  const forecast = predictDailyScans(daily)
  const maxDaily = daily.reduce((max, row) => Math.max(max, row.cnt), 0)
  const recentEvents: EventAnalyticsRow[] = data.events.filter((e) => e.scans > 0).slice(-8).reverse()
  const maxEvent = Math.max(1, ...recentEvents.map((e) => e.present + e.late))
  const maxSection = Math.max(1, ...data.sections.map((s) => s.cnt))
  const totalScans = data.events.reduce((sum, e) => sum + e.scans, 0)
  const totalPresent = data.events.reduce((sum, e) => sum + e.present, 0)
  const totalLate = data.events.reduce((sum, e) => sum + e.late, 0)
  const sessions = sortSessionRows(data.sessions)
  const multiSessionCount = sessionEvents
    ? sessionEvents.filter((e) => Boolean(e.has_am_session) && Boolean(e.has_pm_session)).length
    : null
  const activeEventCount = sessionEvents ? sessionEvents.length : null

  return {
    daily,
    forecast,
    maxDaily,
    recentEvents,
    maxEvent,
    maxSection,
    totalScans,
    totalPresent,
    totalLate,
    sessions,
    multiSessionCount,
    activeEventCount,
  }
}

export function classifyAnalyticsError(raw: string | null | undefined): { kind: AnalyticsErrorKind; message: string } {
  const text = (raw ?? '').trim().toLowerCase()
  if (text.includes('representatives only have scanner access') || text.includes('class representatives')) {
    return {
      kind: 'representative',
      message: 'Representatives only have scanner access.',
    }
  }
  if (text.includes('active organization membership required')) {
    return {
      kind: 'inactive',
      message: 'Your active membership in this organization could not be verified. Switch workspaces or contact an administrator.',
    }
  }
  if (text.includes('failed to fetch') || text.includes('networkerror') || text.includes('network')) {
    return {
      kind: 'network',
      message: 'Unable to reach the server. Check your connection and try again.',
    }
  }
  return {
    kind: 'unknown',
    message: 'Unable to load analytics right now. Please try again.',
  }
}
