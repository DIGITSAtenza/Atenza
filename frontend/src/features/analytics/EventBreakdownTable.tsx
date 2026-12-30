import { tableWrap } from '../../lib/ui'
import type { EventAnalyticsRow } from './model'

interface Props {
  events: readonly EventAnalyticsRow[]
}

export default function EventBreakdownTable({ events }: Props) {
  return (
    <section className="task-paper">
      <div className="section-header">
        <h2>Event breakdown</h2>
        <span className="small muted">Sorted by date</span>
      </div>
      <div
        className={`table-responsive ${tableWrap}`}
        role="region"
        aria-label="Event attendance breakdown"
        tabIndex={0}
      >
        <table className="admin-table">
          <thead>
            <tr>
              <th>Event</th>
              <th>Date</th>
              <th>Scans</th>
              <th>Present</th>
              <th>Late</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr>
                <td colSpan={5} className="small muted" style={{ textAlign: 'center', padding: 18 }}>
                  No events yet
                </td>
              </tr>
            ) : (
              events.map((e) => (
                <tr key={e.event_id}>
                  <td>
                    <strong>{e.event_name}</strong>
                    <br />
                    <span className="small muted">{e.event_id}</span>
                  </td>
                  <td>{e.event_date}</td>
                  <td>{e.scans}</td>
                  <td>
                    <span className="status-badge status-present">{e.present}</span>
                  </td>
                  <td>
                    <span className="status-badge status-late">{e.late}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
