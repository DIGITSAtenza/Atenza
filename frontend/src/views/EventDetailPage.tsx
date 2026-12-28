import { useReviewRevision } from '../features/attendance-reviews/ReviewProvider'
import { isUpcomingEvent } from '../features/events/lifecycle'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, MapPin, QrCode } from 'lucide-react'
import { tableWrap } from '../lib/ui'
import { AttendanceCases } from '../components/AttendanceCases'
import { StationMonitor } from '../features/attendance-stations/StationMonitor'
import './campus-home.css'
import './campus-events.css'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { invalidateStudentEvents } from '../lib/studentEvents'
import EventActions from '../features/events/EventActions'
import { manilaDate, manilaTimestamp } from '../lib/attendanceDate'
import ReportStatus from '../features/reporting/ReportStatus'
import { useReportExport } from '../features/reporting/useReportExport'
import type { AttendanceEvent, AttendanceRecord, AttendanceSummary } from '../lib/types'
import { canCreateEvents, canUseOfficerTools } from '../lib/types'

interface StudentInfo {
  student_id: string
  last_name: string
  first_name: string
  section: string
}

const SESSION_LABELS: Record<string, string> = {
  am_in: 'AM in',
  am_out: 'AM out',
  pm_in: 'PM in',
  pm_out: 'PM out',
}


function summaryBadgeClass(overall: string | null) {
  const sc = (overall ?? '').toLowerCase()
  if (['present', 'late', 'incomplete', 'absent'].includes(sc)) {return `status-${sc}`}
  return 'status-upcoming'
}

export default function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const { profile, roles, scanner } = useAuth()
  const summaryRevision = useReviewRevision('summary:' + eventId)
  const navigate = useNavigate()
  const canEditStatus = canCreateEvents(profile, roles)
  const officer = canUseOfficerTools(profile, roles)
  const back = `/events${useLocation().search}`
  const [attempt, setAttempt] = useState(0)
  const [conflict, setConflict] = useState<string>()
  const [loadError, setLoadError] = useState(false)
  const [event, setEvent] = useState<AttendanceEvent | null>(null)
  const [records, setRecords] = useState<AttendanceRecord[] | null>(null)
  const [summaries, setSummaries] = useState<AttendanceSummary[] | null>(null)
  const [users, setUsers] = useState<StudentInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [savingMode, setSavingMode] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!eventId || !profile) {return}
    let active = true
    setLoadError(false)
    setEvent(null)
    setRecords(null)
    setSummaries(null)
    setUsers([])
    setError(null)
    void supabase
      .from('events')
      .select('*')
      .eq('org_id', profile.org_id)
      .eq('event_id', eventId)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (!active) {return}
        if (e || !data) {setLoadError(true)}
        else {setEvent(data)}
      })

    const scans = supabase
      .from('attendance')
      .select('*')
      .eq('org_id', profile.org_id)
      .eq('event_id', eventId)
    if (!officer) {scans.eq('student_id', profile.student_id)}
    else if (!canEditStatus) {scans.eq('scanned_by', profile.id)}
    void scans
      .order('scan_time', { ascending: true })
      .then(({ data, error: e }) => {
        if (!active) {return}
        if (e) {setLoadError(true)}
        else {setRecords(data ?? [])}
      })

    const summary = supabase
      .from('attendance_summary')
      .select('*')
      .eq('org_id', profile.org_id)
      .eq('event_id', eventId)
    if (!officer) {summary.eq('student_id', profile.student_id)}
    void summary.then(async ({ data, error: e }) => {
        if (!active) {return}
        if (e) {
          setLoadError(true)
          return
        }
        setSummaries(data ?? [])
        const ids = (data ?? []).map((s) => s.student_id)
        if (officer && ids.length > 0) {
          const { data: us } = await supabase
            .from('users')
            .select('student_id, last_name, first_name, section')
            .eq('org_id', profile.org_id)
            .in('student_id', ids)
          if (active) {setUsers(us ?? [])}
        }
      })
    return () => { active = false }
  }, [eventId, profile, officer, canEditStatus, attempt, summaryRevision])

  const userByStudentId = useMemo(() => {
    const map = new Map<string, StudentInfo>()
    for (const u of users) {map.set(u.student_id, u)}
    return map
  }, [users])

  const nameOf = (studentId: string) => {
    const u = userByStudentId.get(studentId)
    return u ? `${u.last_name}, ${u.first_name}` : 'unknown'
  }

  const reports = useReportExport()
  async function changeMode(verify: boolean) {
    if (!eventId || !profile || !canEditStatus || savingMode) {return}
    setSavingMode(true)
    const result = await supabase.rpc('set_event_verification', { p_org: profile.org_id, p_event: eventId, p_verify: verify })
    setSavingMode(false)
    if (result.error) {return setError('Couldn’t change verification. Refresh the event and try again.')}
    setError(null)
    setEvent(prev => prev?.event_id === eventId ? { ...prev, verify_identity: verify } : prev)
  }

  async function deleteEvent() {
    if (!eventId) {return}
    if (!window.confirm(`Permanently delete "${event?.event_name ?? eventId}" and ALL its attendance records?\n\nThis cannot be undone.`)) {return}
    setDeleting(true)
    setError(null)
    const { error: e } = await supabase.rpc('delete_event', { p_event_id: eventId })
    setDeleting(false)
    if (e) {setError(e.message)}
    else {
      invalidateStudentEvents()
      void navigate('/archive')
    }
  }

  const recovery = <div className="home-row" role="alert">
    {event ? 'Some attendance records could not be loaded.' : 'This event is unavailable.'}
    <button type="button" className="btn" onClick={() => setAttempt(n => n + 1)}>Retry</button>
  </div>
  if (!event) {return loadError ? <><Link to={back}>Back to events</Link>{recovery}</> : <p role="status">Loading event…</p>}

  return (
    <div className="campus-home campus-events">
      <Link to={back}><ArrowLeft /> Events</Link>
      {loadError && recovery}
      {conflict && <p role="alert">{conflict}</p>}
      {error && <div className="flash-message flash-danger" role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      <section className="home-paper">
          <h1>{event.event_name}</h1>
          <p className="home-row home-meta"><CalendarDays />{event.event_date} · {event.event_id}</p>
          <p className="home-row home-meta"><MapPin />{event.venue || 'Venue to be confirmed'}</p>
          <div className="home-row">
            <span className={`status-badge status-${event.status ?? 'upcoming'}`}>{event.status ?? 'upcoming'}</span>
            {isUpcomingEvent(event, manilaDate()) &&
              <Link className="btn btn-primary" to={`/my-qr?event_id=${encodeURIComponent(event.event_id)}`}><QrCode /> My ID</Link>}
          </div>
          {event.description && <p className="home-message">{event.description}</p>}
      </section>

      {canEditStatus && (
        <details className="home-paper">
          <summary>Manage event</summary>
          {typeof event.verify_identity === 'boolean' && <label>Attendance mode
            <select disabled={savingMode || deleting} value={event.verify_identity ? 'verify' : 'fast'} onChange={e => void changeMode(e.target.value === 'verify')}>
              <option value="fast">Fast · record on scan</option>
              <option value="verify">Verification · confirm each ID</option>
            </select>
            <small>Ask active stations to refresh after a change. Unconfirmed scans cannot sync in verification mode.</small>
          </label>}
          {profile && !deleting && <EventActions event={event} orgId={profile.org_id} onRefresh={message => {
            setConflict(message)
            setAttempt(n => n + 1)
          }} />}
          <button type="button" className="btn btn-danger" onClick={() => void deleteEvent()} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete event'}
          </button>
        </details>
      )}

      {scanner && event.station_names && <StationMonitor key={JSON.stringify([scanner.auth_user_id,scanner.id,scanner.org_id,event.event_id])} event={event.event_id} org={scanner.org_id} actor={scanner.id} manage={canEditStatus} />}
      <section className="home-paper" aria-label="Session windows">
        <div className="home-row"><h2>Session times</h2><small>Philippine time</small></div>
        <div className="session-windows">
          {!!event.has_am_session && (
            <div className="event-card">
              <div className="event-info">
                <h3>Morning</h3>
                <p>
                  <span>In: <strong>{event.am_timein_start || '—'}</strong> → cutoff <strong>{event.am_timein_cutoff || '—'}</strong></span>
                </p>
                <p>
                  <span>Out: <strong>{event.am_timeout_start || '—'}</strong> → cutoff <strong>{event.am_timeout_cutoff || '—'}</strong></span>
                </p>
              </div>
            </div>
          )}
          {!!event.has_pm_session && (
            <div className="event-card">
              <div className="event-info">
                <h3>Afternoon</h3>
                <p>
                  <span>In: <strong>{event.pm_timein_start || '—'}</strong> → cutoff <strong>{event.pm_timein_cutoff || '—'}</strong></span>
                </p>
                <p>
                  <span>Out: <strong>{event.pm_timeout_start || '—'}</strong> → cutoff <strong>{event.pm_timeout_cutoff || '—'}</strong></span>
                </p>
              </div>
            </div>
          )}
          {!event.has_am_session && !event.has_pm_session && (
            <div className="empty-state">
              <p><strong>No sessions configured</strong><br />This event has no AM/PM windows.</p>
            </div>
          )}
        </div>
      </section>

      <section className="home-paper" aria-label="Attendance summary">
        <div className="section-header">
          <h2>{officer ? 'Attendance summary' : 'My attendance'}</h2>
          {officer && summaries && <span className="badge badge-muted">{summaries.length} students</span>}
        </div>
        <ReportStatus report={reports} />
        {officer && <div className="header-actions">
          <button type="button" className="btn" onClick={() => void reports.run({ kind: 'summary', format: 'csv', eventId })} disabled={reports.busy || !eventId}>Export CSV</button>
          <button type="button" className="btn" onClick={() => void reports.run({ kind: 'summary', format: 'pdf', eventId })} disabled={reports.busy || !eventId}>Print / PDF</button>
        </div>}
        {summaries === null ? loadError ? null : (
          <p className="small muted">Loading…</p>
        ) : summaries.length === 0 ? (
          <div className="empty-state">
            <p><strong>No recorded scans yet</strong><br />Scans will appear here after officers use the QR scanner.</p>
          </div>
        ) : (
          <div className={`${tableWrap} table-responsive`} role="region" aria-label="Attendance by session" tabIndex={0}>
            <table className="data-table" style={{ width: '100%', minWidth: 640 }}>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Section</th>
                  <th>AM</th>
                  <th>AM in</th>
                  <th>AM out</th>
                  <th>PM</th>
                  <th>PM in</th>
                  <th>PM out</th>
                  <th>Overall</th>
                </tr>
              </thead>
              <tbody>
                {summaries.map((s) => (
                  <tr key={s.id}>
                    <td>{s.student_id} — {officer ? nameOf(s.student_id) : profile?.first_name}</td>
                    <td>{officer ? userByStudentId.get(s.student_id)?.section || '-' : profile?.section}</td>
                    <td>{s.am_status || '-'}</td>
                    <td>{manilaTimestamp(s.am_time_in)}</td>
                    <td>{manilaTimestamp(s.am_time_out)}</td>
                    <td>{s.pm_status || '-'}</td>
                    <td>{manilaTimestamp(s.pm_time_in)}</td>
                    <td>{manilaTimestamp(s.pm_time_out)}</td>
                    <td>
                      <span className={`status-badge ${summaryBadgeClass(s.overall_status)}`}>
                        {s.overall_status || '-'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {typeof event.verify_identity === 'boolean' && <AttendanceCases key={`${event.event_id}:${attempt}:${profile?.id}:${profile?.org_id}:${event.status}`}
        event={event.event_id} completed={event.status === 'completed'} />}
      <section className="home-paper" aria-label="Scan history">
        <div className="section-header">
          <h2>{canEditStatus ? 'Scan history' : officer ? 'Scans I recorded' : 'My scans'}</h2>
          {records && <span className="badge badge-muted">{records.length} scans</span>}
        </div>
        {records === null ? loadError ? null : (
          <p className="small muted">Loading…</p>
        ) : records.length === 0 ? (
          <div className="empty-state">
            <p>No scans to show for this event.</p>
          </div>
        ) : (
          <div className={`${tableWrap} table-responsive`} role="region" aria-label="Individual scans" tabIndex={0}>
            <table className="data-table" style={{ width: '100%', minWidth: 520 }}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Student</th>
                  <th>Section</th>
                  <th>Session</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td>{manilaTimestamp(r.scan_time)}</td>
                    <td>{r.student_name}</td>
                    <td>{r.section || '-'}</td>
                    <td>{SESSION_LABELS[r.session_type] ?? r.session_type}</td>
                    <td>{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
