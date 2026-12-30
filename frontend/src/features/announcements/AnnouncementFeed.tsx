import { manilaTimestamp } from '../../lib/attendanceDate'
import { PRIORITY_CLASS, PRIORITY_LABEL } from './model'
import type { AnnouncementRow } from './model'

interface Props {
  items: AnnouncementRow[] | null
  loading: boolean
  error: string | null
  onRetry: () => void
}

export default function AnnouncementFeed({ items, loading, error, onRetry }: Props) {
  return (
    <section className="events-section">
      <div className="section-header">
        <h2>Event updates</h2>
        <span className="badge badge-muted">{items ? `${items.length} total` : '—'}</span>
      </div>

      {error && (
        <div className="flash-message flash-danger" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span>{error}</span>
          <button className="btn btn-sm btn-ghost" type="button" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gap: 10 }}>
        {loading && !items ? (
          <p className="small muted">Loading announcements…</p>
        ) : !items ? null : items.length === 0 ? (
          <div className="empty-state">
            <p>No announcements yet</p>
          </div>
        ) : (
          items.map((a) => (
            <article key={a.id}>
              <div className="task-heading">
                <strong style={{ color: 'var(--campus-accent, var(--maroon))' }}>{a.title}</strong>
                <span className={`status-badge ${PRIORITY_CLASS[a.priority] ?? 'status-present'}`}>
                  {PRIORITY_LABEL[a.priority] ?? a.priority}
                </span>
              </div>
              {a.message && (
                <p className="small muted" style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}>
                  {a.message}
                </p>
              )}
              <div className="small muted" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <span>{manilaTimestamp(a.created_at) || a.created_at?.slice(0, 10) || ''}</span>
                <span>•</span>
                <span>Event: {a.events?.event_name || a.event_id}</span>
                <span>•</span>
                <span style={{ fontFamily: 'monospace' }}>{a.announcement_id}</span>
              </div>
            </article>
          ))
        )}
      </div>

      <p className="small muted" style={{ marginTop: 10 }}>
        Announcements also create in-app notifications for active members of this organization.
      </p>
    </section>
  )
}
