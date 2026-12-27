import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, MapPin, QrCode } from 'lucide-react'
import { tableWrap } from '../lib/ui'
import { AttendanceCases } from '../components/AttendanceCases'
import { StationMonitor } from '../components/AttendanceStations'
import './campus-home.css'
import './campus-events.css'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { invalidateStudentEvents } from '../lib/studentEvents'
import { saveEventStatus } from '../lib/eventStatus'
import { manilaDate, manilaTimestamp } from '../lib/attendanceDate'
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

const STATUS_OPTIONS = ['upcoming', 'active', 'completed', 'cancelled']

function summaryBadgeClass(overall: string | null) {
  const sc = (overall ?? '').toLowerCase()
  if (['present', 'late', 'incomplete', 'absent'].includes(sc)) {return `status-${sc}`}
  return 'status-upcoming'
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function escapeHtml(value: string) {
  return value.replaceAll(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

export default function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const { profile, roles, scanner } = useAuth()
  const navigate = useNavigate()
  const canEditStatus = canCreateEvents(profile, roles)
  const officer = canUseOfficerTools(profile, roles)
  const back = `/events${useLocation().search}`
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState(false)
  const [event, setEvent] = useState<AttendanceEvent | null>(null)
  const [records, setRecords] = useState<AttendanceRecord[] | null>(null)
  const [summaries, setSummaries] = useState<AttendanceSummary[] | null>(null)
  const [users, setUsers] = useState<StudentInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [savingStatus, setSavingStatus] = useState(false)
  const [savingMode, setSavingMode] = useState(false)
  const [confirmedStatus, setConfirmedStatus] = useState('')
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
    setConfirmedStatus('')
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
  }, [eventId, profile, officer, canEditStatus, attempt])

  const userByStudentId = useMemo(() => {
    const map = new Map<string, StudentInfo>()
    for (const u of users) {map.set(u.student_id, u)}
    return map
  }, [users])

  const nameOf = (studentId: string) => {
    const u = userByStudentId.get(studentId)
    return u ? `${u.last_name}, ${u.first_name}` : 'unknown'
  }

  function exportCsv() {
    if (!summaries) {return}
    const rows = [
      ['Student ID', 'Name', 'Section', 'AM', 'AM in', 'AM out', 'PM', 'PM in', 'PM out', 'Overall'],
      ...summaries.map((s) => [
        s.student_id,
        nameOf(s.student_id),
        userByStudentId.get(s.student_id)?.section ?? '',
        s.am_status ?? '',
        s.am_time_in ?? '',
        s.am_time_out ?? '',
        s.pm_status ?? '',
        s.pm_time_in ?? '',
        s.pm_time_out ?? '',
        s.overall_status ?? '',
      ]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\n')
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${eventId}_attendance.csv`)
  }

  function exportPdf() {
    if (!summaries) {return}
    const win = window.open('', '_blank')
    if (!win) {
      setError('Allow pop-ups to open the printable report.')
      return
    }
    const body = summaries
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.student_id)}</td><td>${escapeHtml(nameOf(s.student_id))}</td>` +
          `<td>${escapeHtml(userByStudentId.get(s.student_id)?.section ?? '')}</td>` +
          `<td>${escapeHtml(s.am_status ?? '')}</td><td>${escapeHtml(s.pm_status ?? '')}</td>` +
          `<td>${escapeHtml(s.overall_status ?? '')}</td></tr>`
      )
      .join('')
    win.document.write(`<!doctype html><html><head><title>${escapeHtml(event?.event_name ?? eventId ?? '')}</title>
      <style>body{font-family:system-ui,sans-serif;padding:24px;color:#1a1520}h1{color:#800020}
      table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #d8cac0;padding:6px;text-align:left}
      th{background:#800020;color:#ffd700}</style></head><body>
      <h1>DIGITS Attendance — ${escapeHtml(event?.event_name ?? '')}</h1>
      <p>${escapeHtml(eventId ?? '')} • ${escapeHtml(event?.event_date ?? '')}</p>
      <table><thead><tr><th>Student ID</th><th>Name</th><th>Section</th><th>AM</th><th>PM</th><th>Overall</th></tr></thead>
      <tbody>${body || '<tr><td colspan="6">No attendance rows.</td></tr>'}</tbody></table>
      </body></html>`)
    win.document.close()
    win.print()
  }

  async function setStatus(status: string) {
    if (!eventId || savingStatus) {return}
    setSavingStatus(true)
    setConfirmedStatus('')
    setError(null)
    const problem = await saveEventStatus(eventId, status)
    setSavingStatus(false)
    if (problem) {return setError(problem)}
    setEvent(prev => prev?.event_id === eventId ? { ...prev, status } : prev)
    setConfirmedStatus(`Server confirmed: ${eventId} is ${status}.`)
  }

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
      navigate('/archive')
    }
  }

  const recovery = <div className="home-row" role="alert">
    {event ? 'Some attendance records could not be loaded.' : 'This event is unavailable.'}
    <button className="btn" onClick={() => setAttempt(n => n + 1)}>Retry</button>
  </div>
  if (!event) {return loadError ? <><Link to={back}>Back to events</Link>{recovery}</> : <p role="status">Loading event…</p>}

  return (
    <div className="campus-home campus-events">
      <Link to={back}><ArrowLeft /> Events</Link>
      {loadError && recovery}
      {error && <div className="flash-message flash-danger" role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      <section className="home-paper">
          <h1>{event.event_name}</h1>
          <p className="home-row home-meta"><CalendarDays />{event.event_date} · {event.event_id}</p>
          <p className="home-row home-meta"><MapPin />{event.venue || 'Venue to be confirmed'}</p>
          <div className="home-row">
            <span className={`status-badge status-${event.status ?? 'upcoming'}`}>{event.status ?? 'upcoming'}</span>
            {event.event_date >= manilaDate() && !['completed', 'cancelled'].includes(event.status ?? '') &&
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
          <div className="form-row" style={{ maxWidth: 320 }}>
            <label htmlFor="event-status">Status</label>
            <select
              id="event-status"
              value={event.status ?? 'upcoming'}
              disabled={savingStatus}
              onChange={(e) => void setStatus(e.target.value)}
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <p role="status">{savingStatus ? 'Saving event status…' : confirmedStatus}</p>
          <button type="button" className="btn btn-danger" onClick={() => void deleteEvent()} disabled={savingStatus || deleting}>
            {deleting ? 'Deleting…' : 'Delete event'}
          </button>
        </details>
      )}

      {scanner && event.station_names && <StationMonitor key={event.event_id} event={event.event_id} org={scanner.org_id} names={event.station_names} manage={canEditStatus} />}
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
        {officer && <div className="header-actions">
          <button className="btn" onClick={exportCsv} disabled={!summaries?.length}>Export CSV</button>
          <button className="btn" onClick={exportPdf} disabled={!summaries?.length}>Print / PDF</button>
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

      {typeof event.verify_identity === 'boolean' && <AttendanceCases key={`${event.event_id}:${attempt}:${profile?.id}:${event.status}`}
        event={event.event_id} completed={event.status === 'completed'} refresh={() => setAttempt(n => n + 1)} />}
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
