import { useMemo } from 'react'
import { CalendarDays, CircleCheck, Clock3, Download, Printer, RefreshCw, ScanLine, TrendingUp } from 'lucide-react'
import ReportStatus from '../reporting/ReportStatus'
import { useReportExport } from '../reporting/useReportExport'
import { DailyLine, StatusPie } from './AnalyticsCharts'
import EventBreakdownTable from './EventBreakdownTable'
import { formatSessionLabel, summarizeAttendanceAnalytics } from './metrics'
import { useAttendanceAnalytics } from './useAttendanceAnalytics'

interface Props {
  orgId: number
  actorId: number
  canReport: boolean
  representative: boolean
}

export default function AttendanceAnalyticsView({ orgId, actorId, canReport, representative }: Props) {
  const { loading, result, refresh } = useAttendanceAnalytics({
    orgId,
    actorId,
    canReport,
    representative,
  })
  const reports = useReportExport()

  const data = result?.ok ? result.data : null
  const sessionEvents = result?.ok ? result.sessionEvents : null
  const sessionsUnavailable = result?.ok ? result.sessionsUnavailable : false
  const officer = Boolean(canReport && data?.is_officer)

  const summary = useMemo(
    () => (data ? summarizeAttendanceAnalytics(data, sessionEvents) : null),
    [data, sessionEvents],
  )

  if (representative || (result && !result.ok && result.kind === 'representative')) {
    return (
      <div className="empty-state">
        <p>Representatives only have scanner access.</p>
      </div>
    )
  }

  return (
    <div className="campus-task analytics-page">
      <section className="task-heading">
        <div>
          <h1>Attendance trends</h1>
          <p className="welcome-sub">
            {canReport ? 'Counts include individual time-in and time-out scans.' : 'Your personal event attendance.'}
          </p>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" type="button" onClick={refresh} disabled={loading}>
            <RefreshCw aria-hidden="true" />
            {loading ? 'Loading…' : 'Refresh'}
          </button>
          {officer && (
            <>
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => void reports.run({ kind: 'analytics', format: 'csv' })}
                disabled={loading || reports.busy}
              >
                <Download aria-hidden="true" /> CSV
              </button>
              <button
                className="btn btn-ghost"
                type="button"
                onClick={() => void reports.run({ kind: 'analytics', format: 'pdf' })}
                disabled={loading || reports.busy}
              >
                <Printer aria-hidden="true" /> PDF
              </button>
            </>
          )}
        </div>
      </section>

      <ReportStatus report={reports} />

      {result && !result.ok && (
        <div
          className="flash-message flash-danger"
          role="alert"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span>{result.message}</span>
          <button className="btn btn-sm btn-ghost" type="button" onClick={refresh}>
            Retry
          </button>
        </div>
      )}

      {!data || !summary ? (
        loading && <p className="small muted" role="status">Loading analytics…</p>
      ) : (
        <>
          {!officer && data.personal && (
            <section className="stats-grid" aria-label="Personal attendance summary">
              <div className="stat-card">
                <div className="stat-icon"><CircleCheck aria-hidden="true" /></div>
                <div className="stat-info">
                  <span className="stat-value">{data.personal.present}</span>
                  <span className="stat-label">Events Present</span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon"><CalendarDays aria-hidden="true" /></div>
                <div className="stat-info">
                  <span className="stat-value">{data.personal.total}</span>
                  <span className="stat-label">Events Tracked</span>
                </div>
              </div>
            </section>
          )}

          {officer && (
            <section className="stats-grid" aria-label="Analytics KPIs">
              <div className="stat-card">
                <div className="stat-icon"><CalendarDays aria-hidden="true" /></div>
                <div className="stat-info">
                  <span className="stat-value">{data.events.length}</span>
                  <span className="stat-label">Events Tracked</span>
                </div>
              </div>
              <div className="stat-card stat-present">
                <div className="stat-icon"><ScanLine aria-hidden="true" /></div>
                <div className="stat-info">
                  <span className="stat-value">{summary.totalScans}</span>
                  <span className="stat-label">Total Scans</span>
                </div>
              </div>
              <div className="stat-card stat-incomplete">
                <div className="stat-icon"><Clock3 aria-hidden="true" /></div>
                <div className="stat-info">
                  <span className="stat-value">
                    {summary.multiSessionCount === null ? '—' : summary.multiSessionCount}
                  </span>
                  <span className="stat-label">Active or upcoming AM + PM events</span>
                </div>
              </div>
              <div className="stat-card stat-late">
                <div className="stat-icon"><TrendingUp aria-hidden="true" /></div>
                <div className="stat-info">
                  <span className="stat-value" style={{ fontSize: 15 }}>
                    {summary.forecast ? summary.forecast.next_3.join(' → ') : 'Not enough data'}
                  </span>
                  <span className="stat-label">Estimated scans · next 3 days</span>
                </div>
              </div>
            </section>
          )}

          {officer && (
            <div className="analytics-panel-grid">
              <section className="task-paper analytics-panel">
                <div className="section-header">
                  <h2>Daily scans</h2>
                  <span className="small muted">Last 14 days · Manila</span>
                </div>
                {summary.maxDaily === 0 ? (
                  <p className="small muted">No scans in the last 14 days.</p>
                ) : (
                  <DailyLine days={summary.daily} peak={summary.maxDaily} />
                )}
                <p className="small muted" style={{ marginTop: 8 }}>
                  {summary.forecast
                    ? `Scan volume is ${summary.forecast.trend}. Estimates use a linear trend over 14 days, including days without scans.`
                    : 'Forecasts need at least three days with scans.'}
                </p>
              </section>

              <section className="task-paper analytics-panel">
                <div className="section-header">
                  <h2>Scan status</h2>
                  <span className="small muted">All events</span>
                </div>
                <StatusPie present={summary.totalPresent} late={summary.totalLate} />
              </section>

              <section className="task-paper analytics-panel">
                <div className="section-header">
                  <h2>Recent events</h2>
                  <span className="small muted">
                    <i className="hbar-fill present" /> Present / <i className="hbar-fill late" /> Late
                  </span>
                </div>
                {summary.recentEvents.length === 0 ? (
                  <p className="small muted">No events with scans yet.</p>
                ) : (
                  <div className="hbar-chart">
                    {summary.recentEvents.map((e) => (
                      <div className="hbar-row" key={e.event_id}>
                        <span className="hbar-label" title={e.event_name}>{e.event_name}</span>
                        <div className="hbar-track">
                          <div className="hbar-fill present" style={{ width: `${(e.present / summary.maxEvent) * 100}%` }} />
                          <div className="hbar-fill late" style={{ width: `${(e.late / summary.maxEvent) * 100}%` }} />
                        </div>
                        <span className="small muted">{e.present}/{e.late}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="task-paper analytics-panel">
                <div className="section-header">
                  <h2>Scans by section</h2>
                  <span className="small muted">Total · Present</span>
                </div>
                {data.sections.length === 0 ? (
                  <p className="small muted">No section data.</p>
                ) : (
                  <div className="hbar-chart">
                    {data.sections.map((s) => (
                      <div className="hbar-row" key={s.section}>
                        <span className="hbar-label">{s.section}</span>
                        <div className="hbar-track">
                          <div className="hbar-fill present" style={{ width: `${(s.cnt / summary.maxSection) * 100}%` }} />
                        </div>
                        <span className="small muted">{s.cnt} · {s.present}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="task-paper analytics-panel">
                <div className="section-header">
                  <h2>Session totals</h2>
                </div>
                {sessionsUnavailable || summary.multiSessionCount === null || summary.activeEventCount === null ? (
                  <p className="small muted">Active/upcoming session breakdown is temporarily unavailable.</p>
                ) : (
                  <div className="small muted" style={{ lineHeight: 1.6 }}>
                    <strong style={{ color: 'var(--campus-accent, var(--maroon))' }}>
                      {summary.multiSessionCount}
                    </strong>{' '}
                    of <strong>{summary.activeEventCount}</strong> active/upcoming events are multi-session (AM + PM).
                  </div>
                )}
                <hr className="divider" />
                <div>
                  {summary.sessions.length === 0 && <p className="small muted">No session scans yet.</p>}
                  {summary.sessions.map((s) => (
                    <div key={s.session_type} className="session-row small muted">
                      <strong>{formatSessionLabel(s.session_type)}</strong>
                      <span>
                        {s.cnt} scans · {s.present} present · {s.late} late
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {officer && <EventBreakdownTable events={data.events} />}
        </>
      )}
    </div>
  )
}
