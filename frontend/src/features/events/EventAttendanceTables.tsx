import { manilaTimestamp } from '../../lib/attendanceDate'
import { tableWrap } from '../../lib/ui'
import type { AttendanceRecord, AttendanceSummary, UserProfile } from '../../lib/types'
import ReportStatus from '../reporting/ReportStatus'
import type { useReportExport } from '../reporting/useReportExport'
import { formatRosterName, SESSION_LABELS, summaryBadgeClass } from './detail'
import type { StudentRosterEntry } from './detail'

interface SummaryTableProps {
  eventId: string
  profile: UserProfile
  officer: boolean
  summaries: AttendanceSummary[] | null
  summariesError: string | null
  roster: Record<string, StudentRosterEntry>
  rosterWarning: string | null
  reports: ReturnType<typeof useReportExport>
  onRetry: () => void
}

export function EventSummaryTable({
  eventId,
  profile,
  officer,
  summaries,
  summariesError,
  roster,
  rosterWarning,
  reports,
  onRetry,
}: SummaryTableProps) {
  return (
    <section className="home-paper" aria-label="Attendance summary">
      <div className="section-header">
        <h2>{officer ? 'Attendance summary' : 'My attendance'}</h2>
        {officer && summaries && <span className="badge badge-muted">{summaries.length} students</span>}
      </div>
      <ReportStatus report={reports} />
      {officer && (
        <div className="header-actions">
          <button
            type="button"
            className="btn"
            onClick={() => void reports.run({ kind: 'summary', format: 'csv', eventId })}
            disabled={reports.busy || !eventId}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void reports.run({ kind: 'summary', format: 'pdf', eventId })}
            disabled={reports.busy || !eventId}
          >
            Print / PDF
          </button>
        </div>
      )}
      {summariesError && (
        <div className="home-row" role="alert">
          <span>{summariesError}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}
      {rosterWarning && (
        <div className="home-row" role="status">
          <span className="small muted">{rosterWarning}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}
      {summaries === null ? (
        summariesError ? null : <p className="small muted">Loading…</p>
      ) : summaries.length === 0 ? (
        <div className="empty-state">
          <p>
            <strong>No recorded scans yet</strong>
            <br />
            Scans will appear here after officers use the QR scanner.
          </p>
        </div>
      ) : (
        <div
          className={`${tableWrap} table-responsive`}
          role="region"
          aria-label="Attendance by session"
          tabIndex={0}
        >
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
                  <td>
                    {s.student_id} — {officer ? formatRosterName(s.student_id, roster) : profile.first_name}
                  </td>
                  <td>{officer ? roster[s.student_id]?.section || '-' : profile.section}</td>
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
  )
}

interface ScanHistoryTableProps {
  officer: boolean
  canEditStatus: boolean
  records: AttendanceRecord[] | null
  recordsError: string | null
  onRetry: () => void
}

export function EventScanHistoryTable({
  officer,
  canEditStatus,
  records,
  recordsError,
  onRetry,
}: ScanHistoryTableProps) {
  return (
    <section className="home-paper" aria-label="Scan history">
      <div className="section-header">
        <h2>{canEditStatus ? 'Scan history' : officer ? 'Scans I recorded' : 'My scans'}</h2>
        {records && <span className="badge badge-muted">{records.length} scans</span>}
      </div>
      {recordsError && (
        <div className="home-row" role="alert">
          <span>{recordsError}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}
      {records === null ? (
        recordsError ? null : <p className="small muted">Loading…</p>
      ) : records.length === 0 ? (
        <div className="empty-state">
          <p>No scans to show for this event.</p>
        </div>
      ) : (
        <div
          className={`${tableWrap} table-responsive`}
          role="region"
          aria-label="Individual scans"
          tabIndex={0}
        >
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
  )
}
