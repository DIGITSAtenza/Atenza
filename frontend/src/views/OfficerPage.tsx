import { useEffect, useRef, useState } from 'react'
import { ReviewInbox } from '../components/AttendanceCases'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import CreateEventDialog from '../features/events/CreateEventDialog'
import { supabase } from '../lib/supabase'
import EventActions from '../features/events/EventActions'
import { isUpcomingEvent } from '../features/events/lifecycle'
import { loadManagementEvents } from '../features/events/management'
import type { ManagementEvent } from '../features/events/management'
import { manilaDate } from '../lib/attendanceDate'
import { CalendarDays, ChartNoAxesCombined, Check, CircleCheck, Lock, Megaphone, Plus, ScanLine, Settings, ShieldCheck, Users } from 'lucide-react'
import { FINANCE_ENABLED } from '../lib/features'
import ReportStatus from '../features/reporting/ReportStatus'
import { useReportExport } from '../features/reporting/useReportExport'
import { tableWrap } from '../lib/ui'
import { canAccessAdminPanel, canCreateEvents, managementRedirect } from '../lib/types'
import { recentReports, regenerate } from '../features/reporting/history'
import type { SavedReport } from '../features/reporting/history'

/** Port of `templates/officer_dashboard.html`. */
export default function OfficerPage() {
  const { profile, roles } = useAuth()
  const [events, setEvents] = useState<ManagementEvent[] | null>(null)
  const [todayAttendance, setTodayAttendance] = useState(0)
  const [savedReports, setSavedReports] = useState<SavedReport[]>([])
  const [flash, setFlash] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [reportEvent, setReportEvent] = useState('')
  const fullAccess = canAccessAdminPanel(profile, roles)
  const canCreate = canCreateEvents(profile, roles)
  const redirect = managementRedirect(profile, roles)

  const reports = useReportExport(() => { void load() })
  const [moreHistory, setMoreHistory] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const request = useRef(0)
  const orgId = profile?.org_id
  async function olderReports() {
    const last = savedReports.at(-1)
    if (!orgId || !last || loadingHistory) { return }
    const current = request.current
    setLoadingHistory(true)
    const { data, error } = await recentReports(orgId, last.id)
    if (current !== request.current) { return }
    setLoadingHistory(false)
    if (error) {
      setFlash({kind: 'err', text: 'Could not load older exports. Try again.'})
      return
    }
    setSavedReports(previous => [...previous, ...data])
    setMoreHistory(data.length === 10)
  }

  async function load() {
    if (!orgId) { return }
    const current = ++request.current
    const [eventsRes, todayRes, reportsRes] = await Promise.all([
      loadManagementEvents(orgId),
      supabase
        .from('attendance')
        .select('id', { count: 'exact', head: true })
        .eq('attendance_date', manilaDate()),
      recentReports(orgId),
    ])
    if (current !== request.current) { return }
    if (eventsRes.error) {setFlash({ kind: 'err', text: eventsRes.error.message })}
    else {setEvents(eventsRes.data)}
    setTodayAttendance(todayRes.count ?? 0)
    if (reportsRes.error) { setFlash({ kind: 'err', text: 'Could not load export history.' }) }
    setLoadingHistory(false)
    setMoreHistory(reportsRes.data?.length === 10)
    setSavedReports((reportsRes.data ?? []) as SavedReport[])
  }

  useEffect(() => {
    setReportEvent('')
    setSavedReports([])
    setMoreHistory(false)
    if (!redirect) {
      void load()
    }
    return () => { request.current++ }
  }, [redirect, orgId])

  async function flashMsg(kind: 'ok' | 'err', text: string) {
    setFlash({ kind, text })
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 2600)
    })
    setFlash((current) => (current?.text === text ? null : current))
  }

  const today = manilaDate()
  const upcoming = (events ?? []).filter(event => isUpcomingEvent(event, today)).reverse()

  if (redirect) {
    return <Navigate to={redirect} replace />
  }

  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Management center</h1>
          <p className="welcome-sub">
            <span>{profile?.student_id ?? '—'}</span>
            <span style={{ opacity: 0.35 }}>•</span>
            <span>{profile?.section ?? '—'}</span>
          </p>
        </div>
        <div className="header-actions">
          {canCreate && (
            <button type="button" className="btn btn-primary btn-create-event" onClick={() => setModalOpen(true)}>
              Create event
            </button>
          )}
          <Link to="/scan" className="btn btn-ghost"><ScanLine /> Scan attendance</Link>
        </div>
      </section>

      {flash && (
        <div className={`flash-message ${flash.kind === 'ok' ? 'flash-success' : 'flash-danger'}`} role="status">
          {flash.text}
        </div>
      )}

      <ReviewInbox />
      <nav className="task-tabs" aria-label="Management">
        <Link to="/events">Events</Link><Link to="/offline">Sync &amp; reviews</Link>
        {FINANCE_ENABLED && <Link to="/finance">Finance</Link>}
        <Link to="/analytics">Analytics</Link>
        {fullAccess && <Link to="/admin">Administration</Link>}
      </nav>
      <details className="task-paper"><summary>Overview · {todayAttendance} attendance records today</summary>
      <section className="stats-grid" aria-label="Officer statistics">
        <div className="stat-card">
          <div className="stat-icon"><CalendarDays /></div>
          <div className="stat-info">
            <span className="stat-value">{upcoming.length}</span>
            <span className="stat-label">Upcoming Events</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><CircleCheck /></div>
          <div className="stat-info">
            <span className="stat-value">{todayAttendance}</span>
            <span className="stat-label">Today&apos;s Attendance</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon"><Users /></div>
          <div className="stat-info">
            <span className="stat-value">{roles.length}</span>
            <span className="stat-label">My Roles</span>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">{fullAccess ? <ChartNoAxesCombined /> : <Lock />}</div>
          <div className="stat-info">
            <span className="stat-value" style={{ fontSize: fullAccess ? undefined : 16 }}>
              {fullAccess ? upcoming.filter((event) => event.status === 'active').length : 'Limited'}
            </span>
            <span className="stat-label">{fullAccess ? 'Active Events' : 'Access Level'}</span>
          </div>
        </div>
      </section>

      </details>
      <details className="task-paper"><summary>Officer tools</summary>
        <div className="action-grid">
          <Link to="/scan" className="action-card">
            <span className="action-icon"><ScanLine /></span>
            <span className="action-label">Scan attendance</span>
            <span className="small muted">AM / PM sessions</span>
          </Link>
          {fullAccess && (
            <>
              <Link to="/announcements" className="action-card">
                <span className="action-icon"><Megaphone /></span>
                <span className="action-label">Announcements</span>
                <span className="small muted">Notify students</span>
              </Link>
              <Link to="/analytics" className="action-card">
                <span className="action-icon"><ChartNoAxesCombined /></span>
                <span className="action-label">Analytics</span>
                <span className="small muted">Trends &amp; reports</span>
              </Link>
            </>
          )}
          {fullAccess && (
            <Link to="/admin" className="action-card">
              <span className="action-icon"><ShieldCheck /></span>
              <span className="action-label">Administration</span>
              <span className="small muted">Users &amp; verification</span>
            </Link>
          )}
          <Link to="/settings" className="action-card">
            <span className="action-icon"><Settings /></span>
            <span className="action-label">Settings</span>
            <span className="small muted">Profile &amp; password</span>
          </Link>
        </div>
      </details>

      <section className="events-section" aria-label="Upcoming events">
        <div className="section-header">
          <h2>Upcoming events</h2>
          {upcoming.length > 0 && <span className="badge badge-muted">{upcoming.length} total</span>}
        </div>
        {!events ? (
          <span role="status">Loading attendance…</span>
        ) : upcoming.length ? (
          <div className="events-list">
            {upcoming.map((event) => (
              <div className="event-card" key={event.id}>
                <div className="event-info">
                  <h3 title={event.event_name}>{event.event_name}</h3>
                  <p>
                    <span>{event.event_date}</span>
                    <span style={{ opacity: 0.35 }}>•</span>
                    <span>{event.venue || 'Venue to be confirmed'}</span>
                  </p>
                  <div className="event-meta">
                    <span className={`status-badge status-${(event.status ?? 'upcoming').toLowerCase()}`}>
                      {event.status ?? 'upcoming'}
                    </span>
                    {event.has_am_session === 1 && <span className="session-pill am">AM</span>}
                    {event.has_pm_session === 1 && <span className="session-pill pm">PM</span>}
                    <span className="small muted" style={{ marginLeft: 2 }}>{event.event_id}</span>
                  </div>
                </div>
                <div className="event-actions">
                  <Link to={`/events/${event.event_id}`} className="btn btn-sm btn-ghost">View</Link>
                  {canCreate && orgId && (
                    <EventActions event={event} orgId={orgId} onRefresh={conflict => {
                      if (conflict) { setFlash({ kind: 'err', text: conflict }) }
                      void load()
                    }} />
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <p>
              <strong>No upcoming events</strong>
              <br />
              View past events in the Events calendar.
            </p>
            {canCreate ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setModalOpen(true)}>
                <Plus size={16} aria-hidden="true" /> Create Event
              </button>
            ) : (
              <span className="small muted">Ask a full-access officer to create one.</span>
            )}
          </div>
        )}
      </section>

      <section className="events-section" aria-label="Attendance reports">
        <div className="section-header">
          <h2>Attendance reports</h2>
          <span className="small muted">CSV and print</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Link to="/analytics" className="btn btn-sm btn-ghost">Analytics</Link>
        </div>
        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <label htmlFor="reportEventSelect">Event for report</label>
          <select
            id="reportEventSelect"
            value={reportEvent}
            onChange={(event) => setReportEvent(event.target.value)}
            style={{ flex: '1 1 220px', minWidth: 0 }}
          >
            <option value="">All events</option>
            {events?.map((event) => (
              <option key={event.event_id} value={event.event_id}>
                {event.event_name} — {event.event_date}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-sm btn-ghost" disabled={reports.busy} onClick={() => void reports.run({ kind: 'attendance', format: 'csv', eventId: reportEvent || undefined })}>
            Export CSV
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={reports.busy} onClick={() => void reports.run({ kind: 'attendance', format: 'pdf', eventId: reportEvent || undefined })}>
            Print / PDF
          </button>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>
          Records are sorted by name. Timestamps use Philippine time.
        </p>
        <ReportStatus report={reports} />
        <p className="small muted">Regenerated reports use current data. Older files download as originally saved.</p>
        <div id="savedReports" className={`table-responsive ${tableWrap}`} role="region" aria-label="Export history" tabIndex={0} style={{ marginTop: 14 }}>
          <table className="admin-table" style={{ width: '100%', minWidth: 520 }}>
            <thead>
              <tr><th>Recent export</th><th>Event</th><th>Created</th><th /></tr>
            </thead>
            <tbody>
              {savedReports.length ? (
                savedReports.map((report) => (
                  <tr key={report.id}>
                    <td>{report.filename} {report.record_count !== null && ('(' + report.record_count + ' records)')}</td>
                    <td>{report.event_id || (['event','summary'].includes(report.report_kind ?? '') ? 'Deleted event' : 'All events')}</td>
                    <td>{report.created_at}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={reports.busy || Boolean(report.report_kind && !regenerate(report))}
                        onClick={() => void reports.run(regenerate(report) ?? report)}
                      >
                        {report.report_kind ? 'Regenerate' : 'Download'}
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={4} className="small muted">No saved reports yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {moreHistory && <button type="button" className="btn btn-sm" disabled={loadingHistory}
          onClick={() => void olderReports()}>{loadingHistory ? 'Loading...' : 'Show older exports'}</button>}
      </section>

      <section className="access-info" aria-label="Access level">
        <div className="info-card">
          <h3>Your access</h3>
          {fullAccess ? (
            <p className="access-full" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={18} aria-hidden="true" />
              <span>Admin access — create events, post announcements, manage members and export reports.</span>
            </p>
          ) : (
            <p className="access-limited" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Check size={18} aria-hidden="true" />
              <span>Officer access — scan attendance, review requests and export reports.</span>
            </p>
          )}
          <p className="access-detail">Roles: {roles.length ? roles.join(', ') : 'None'}</p>
        </div>
      </section>

      {canCreate && profile && (
        <CreateEventDialog owner={profile} open={modalOpen} onDismiss={() => setModalOpen(false)}
          onCreated={() => {
            void flashMsg('ok', 'Event created.')
            void load()
          }} />
      )}
    </div>
  )
}
