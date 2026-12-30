import { Link } from 'react-router-dom'
import { Archive, Download, FileText } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import EventActions from '../features/events/EventActions'
import { useEventArchive } from '../features/management/useEventArchive'
import ReportStatus from '../features/reporting/ReportStatus'
import { useReportExport } from '../features/reporting/useReportExport'
import { canCreateEvents, canUseOfficerTools } from '../lib/types'
import type { UserProfile } from '../lib/types'
import { tableWrap } from '../lib/ui'

export default function ArchivePage() {
  const { profile, roles } = useAuth()
  if (!profile) {
    return <p className="small muted" role="status">Loading archive…</p>
  }
  return <ArchiveContent key={`${profile.id}:${profile.org_id}`} profile={profile} roles={roles} />
}

function ArchiveContent({ profile, roles }: { profile: UserProfile; roles: string[] }) {
  const isOfficer = canUseOfficerTools(profile, roles)
  const canManageEvents = canCreateEvents(profile, roles)
  const reports = useReportExport()
  const archive = useEventArchive(profile.org_id, profile.id)

  return (
    <div className="campus-task campus-management">
      <ReportStatus report={reports} />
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

      {archive.error && (
        <div
          className="flash-message flash-danger"
          role="alert"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span>{archive.error}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => archive.refresh()}>
            Retry
          </button>
        </div>
      )}
      {archive.conflict && <p role="alert">{archive.conflict}</p>}

      <section className="task-paper">
        <div className="section-header">
          <h2>Completed / Cancelled</h2>
          <span className="badge badge-muted">{archive.events.length} total</span>
        </div>
        {archive.loading ? (
          <p className="small muted" role="status">Loading archived events…</p>
        ) : archive.events.length > 0 ? (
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
                {archive.events.map((e) => (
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
                        {isOfficer && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              disabled={reports.busy}
                              onClick={() => void reports.run({ kind: 'attendance', format: 'csv', eventId: e.event_id })}
                            >
                              <Download size={15} aria-hidden="true" /> CSV
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              disabled={reports.busy}
                              onClick={() => void reports.run({ kind: 'attendance', format: 'pdf', eventId: e.event_id })}
                            >
                              <FileText size={15} aria-hidden="true" /> PDF
                            </button>
                          </>
                        )}
                        {canManageEvents && (
                          <EventActions
                            event={e}
                            orgId={profile.org_id}
                            onRefresh={(message) => archive.refresh(message)}
                          />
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
          Completed and cancelled events stay available for reports. Reopening or restoring an event
          returns it to Upcoming. Find past dates under Events → Past.
        </p>
      </section>
    </div>
  )
}
