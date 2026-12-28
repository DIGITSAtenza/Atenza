import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, Download, FileText, RotateCcw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { saveEventStatus } from '../lib/eventStatus'
import { csvCell, downloadBlob, escapeHtml } from '../lib/reports'
import { tableWrap } from '../lib/ui'
import { canCreateEvents, canUseOfficerTools } from '../lib/types'

interface ArchivedEvent {
  event_id: string
  event_name: string
  event_date: string
  venue: string | null
  status: string
  has_am_session: number | boolean | null
  has_pm_session: number | boolean | null
}

interface Row {
  attendance_date: string | null
  scan_time: string | null
  student_name: string
  section: string
  session_type: string
  status: string
}

async function fetchEventRows(eventId: string): Promise<Row[]> {
  const { data, error } = await supabase
    .from('attendance')
    .select('attendance_date, scan_time, student_name, section, session_type, status')
    .eq('event_id', eventId)
    .order('student_name', { ascending: true })
  if (error) {
    throw new Error(error.message)
  }
  return (data ?? []) as Row[]
}

export default function ArchivePage() {
  const { profile, roles } = useAuth()
  const isOfficer = canUseOfficerTools(profile, roles)
  const canManageEvents = canCreateEvents(profile, roles)

  const [events, setEvents] = useState<ArchivedEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) {
      return
    }
    let active = true
    setLoading(true)
    void supabase
      .from('events')
      .select('event_id, event_name, event_date, venue, status, has_am_session, has_pm_session')
      .in('status', ['completed', 'cancelled'])
      .order('event_date', { ascending: false })
      .then(({ data, error: e }) => {
        if (!active) {
          return
        }
        if (e) {
          setError(e.message)
        } else {
          setEvents((data ?? []) as ArchivedEvent[])
        }
        setLoading(false)
      })
    return () => { active = false }
  }, [profile])

  async function reactivate(eventId: string) {
    if (!window.confirm(`Reactivate ${eventId} to upcoming?`)) {
      return
    }
    setError(null)
    setBusy(eventId)
    const e = await saveEventStatus(eventId, 'upcoming')
    setBusy(null)
    if (e) {
      setError(e)
      return
    }
    setEvents((prev) => prev.filter((ev) => ev.event_id !== eventId))
  }

  async function exportCsv(eventId: string) {
    setBusy(`csv-${eventId}`)
    setError(null)
    try {
      const rows = await fetchEventRows(eventId)
      const header = ['Date', 'Timestamp', 'Name', 'Section', 'Session', 'Status']
      const csv = [
        header.join(','),
        ...rows.map((row) =>
          [row.attendance_date ?? '', row.scan_time ?? '', row.student_name, row.section, row.session_type, row.status]
            .map((value) => csvCell(value))
            .join(',')
        ),
      ].join('\n')
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `attendance-${eventId}.csv`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  async function exportPdf(eventId: string, eventName: string) {
    setBusy(`pdf-${eventId}`)
    setError(null)
    try {
      const rows = await fetchEventRows(eventId)
      const win = window.open('', '_blank')
      if (!win) {
        throw new Error('Allow pop-ups to open the printable report.')
      }
      const body = rows
        .map(
          (row) =>
            `<tr><td>${escapeHtml(row.attendance_date ?? '')}</td><td>${escapeHtml(row.scan_time ?? '')}</td>` +
            `<td>${escapeHtml(row.student_name)}</td><td>${escapeHtml(row.section)}</td>` +
            `<td>${escapeHtml(row.session_type)}</td><td>${escapeHtml(row.status)}</td></tr>`
        )
        .join('')
      win.document.write(`<!doctype html><html><head><title>${escapeHtml(eventName)}</title>
        <style>body{font-family:system-ui,sans-serif;padding:24px;color:#1a1520}h1{color:#800020}
        table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #d8cac0;padding:6px;text-align:left}
        th{background:#800020;color:#ffd700}</style></head><body>
        <h1>DIGITS Attendance — ${escapeHtml(eventName)}</h1>
        <table><thead><tr><th>Date</th><th>Timestamp</th><th>Name</th><th>Section</th><th>Session</th><th>Status</th></tr></thead>
        <tbody>${body || '<tr><td colspan="6">No attendance rows.</td></tr>'}</tbody></table>
        </body></html>`)
      win.document.close()
      win.print()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Archive</h1>
          <p className="welcome-sub">Completed and cancelled events — kept out of main feeds, still exportable</p>
        </div>
        <div className="header-actions">
          <Link to="/" className="btn btn-ghost">← Home</Link>
          {isOfficer && <Link to="/officer" className="btn btn-ghost">Management center</Link>}
        </div>
      </section>

      {error && <div className="flash-message flash-danger" role="alert">{error}</div>}

      <section className="task-paper">
        <div className="section-header">
          <h2>Completed / Cancelled</h2>
          <span className="badge badge-muted">{events.length} total</span>
        </div>
        {loading ? (
          <p className="small muted">Loading…</p>
        ) : events.length > 0 ? (
          <div className={`table-responsive ${tableWrap}`} role="region" aria-label="Archived events" tabIndex={0}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Date</th>
                  <th>Venue</th>
                  <th>Status</th>
                  <th>AM / PM</th>
                  <th style={{ minWidth: 160 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.event_id}>
                    <td>
                      <strong style={{ color: 'var(--campus-accent, var(--maroon))' }}>{e.event_name}</strong>
                      <br />
                      <span className="small muted" style={{ fontFamily: 'monospace' }}>{e.event_id}</span>
                    </td>
                    <td className="small">{e.event_date}</td>
                    <td className="small muted">{e.venue || 'TBA'}</td>
                    <td><span className={`status-badge status-${e.status}`}>{e.status}</span></td>
                    <td>
                      {!!e.has_am_session && <span className="session-pill am">AM</span>}
                      {!!e.has_pm_session && <span className="session-pill pm">PM</span>}
                      {!e.has_am_session && !e.has_pm_session && <span className="small muted">—</span>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={busy === `csv-${e.event_id}`}
                          onClick={() => { void exportCsv(e.event_id) }}
                        >
                          <Download size={15} aria-hidden="true" /> Excel
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={busy === `pdf-${e.event_id}`}
                          onClick={() => { void exportPdf(e.event_id, e.event_name) }}
                        >
                          <FileText size={15} aria-hidden="true" /> PDF
                        </button>
                        {canManageEvents && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={busy === e.event_id}
                            onClick={() => { void reactivate(e.event_id) }}
                          >
                            <RotateCcw size={15} aria-hidden="true" /> Reactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon"><Archive aria-hidden="true" /></div>
            <p>
              <strong>No archived events</strong>
              <br />
              When an event is marked <code>completed</code> or <code>cancelled</code> it moves here and stays exportable via Excel or PDF.
            </p>
            {canManageEvents && <Link to="/events" className="btn btn-sm btn-primary">Manage events</Link>}
          </div>
        )}
      </section>

      <section className="task-paper">
        <h3 style={{ color: 'var(--campus-accent, var(--maroon))', fontSize: 14, fontWeight: 800, marginBottom: 6 }}>How status works</h3>
        <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
          Dashboards show only <span className="status-badge status-upcoming">upcoming</span> and{' '}
          <span className="status-badge status-active">active</span> events sorted by <code>event_date</code>, so newly created
          events appear immediately. Mark an event <code>completed</code> or <code>cancelled</code> to move it to the archive.
          Analytics and reports keep historical date windows for trends.
        </p>
      </section>
    </div>
  )
}
