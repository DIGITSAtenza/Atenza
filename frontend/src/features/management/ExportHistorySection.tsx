import { Link } from 'react-router-dom'
import { manilaTimestamp } from '../../lib/attendanceDate'
import { tableWrap } from '../../lib/ui'
import type { ManagementEvent } from '../events/management'
import ReportStatus from '../reporting/ReportStatus'
import { regenerate } from '../reporting/history'
import type { SavedReport } from '../reporting/history'
import type { useReportExport } from '../reporting/useReportExport'

interface Props {
  events: ManagementEvent[] | null
  reportEvent: string
  savedReports: SavedReport[]
  reportsError: string | null
  moreHistory: boolean
  loadingHistory: boolean
  reports: ReturnType<typeof useReportExport>
  onSelectEvent: (eventId: string) => void
  onLoadOlder: () => void
  onRetry: () => void
}

export default function ExportHistorySection({
  events,
  reportEvent,
  savedReports,
  reportsError,
  moreHistory,
  loadingHistory,
  reports,
  onSelectEvent,
  onLoadOlder,
  onRetry,
}: Props) {
  return (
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
          onChange={(event) => onSelectEvent(event.target.value)}
          style={{ flex: '1 1 220px', minWidth: 0 }}
        >
          <option value="">All events</option>
          {events?.map((event) => (
            <option key={event.event_id} value={event.event_id}>
              {event.event_name} — {event.event_date}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={reports.busy}
          onClick={() => void reports.run({ kind: 'attendance', format: 'csv', eventId: reportEvent || undefined })}
        >
          Export CSV
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={reports.busy}
          onClick={() => void reports.run({ kind: 'attendance', format: 'pdf', eventId: reportEvent || undefined })}
        >
          Print / PDF
        </button>
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>
        Records are sorted by name. Timestamps use Philippine time.
      </p>
      <ReportStatus report={reports} />
      {reportsError && (
        <div
          className="flash-message flash-danger"
          role="alert"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span>{reportsError}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}
      <p className="small muted">Regenerated reports use current data. Older files download as originally saved.</p>
      <div
        id="savedReports"
        className={`table-responsive ${tableWrap}`}
        role="region"
        aria-label="Export history"
        tabIndex={0}
        style={{ marginTop: 14 }}
      >
        <table className="admin-table" style={{ width: '100%', minWidth: 520 }}>
          <thead>
            <tr>
              <th>Recent export</th>
              <th>Event</th>
              <th>Created</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {savedReports.length > 0 ? (
              savedReports.map((report) => (
                <tr key={report.id}>
                  <td>
                    {report.filename}
                    {report.record_count !== null && ` (${report.record_count} records)`}
                  </td>
                  <td>
                    {report.event_id ||
                      (['event', 'summary'].includes(report.report_kind ?? '') ? 'Deleted event' : 'All events')}
                  </td>
                  <td>{manilaTimestamp(report.created_at) || report.created_at}</td>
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
              <tr>
                <td colSpan={4} className="small muted">No saved reports yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {moreHistory && (
        <button
          type="button"
          className="btn btn-sm"
          disabled={loadingHistory}
          onClick={onLoadOlder}
        >
          {loadingHistory ? 'Loading...' : 'Show older exports'}
        </button>
      )}
    </section>
  )
}
