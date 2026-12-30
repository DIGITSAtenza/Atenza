import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import EventActions from '../events/EventActions'
import type { ManagementEvent } from '../events/management'

interface Props {
  orgId: number
  loading: boolean
  events: ManagementEvent[] | null
  upcoming: ManagementEvent[]
  eventsError: string | null
  canCreate: boolean
  onOpenCreate: () => void
  onRetry: () => void
  onLifecycleRefresh: (conflict?: string) => void
}

export default function UpcomingEventsSection({
  orgId,
  loading,
  events,
  upcoming,
  eventsError,
  canCreate,
  onOpenCreate,
  onRetry,
  onLifecycleRefresh,
}: Props) {
  return (
    <section className="events-section" aria-label="Upcoming events">
      <div className="section-header">
        <h2>Upcoming events</h2>
        {upcoming.length > 0 && <span className="badge badge-muted">{upcoming.length} total</span>}
      </div>

      {eventsError && (
        <div
          className="flash-message flash-danger"
          role="alert"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span>{eventsError}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}

      {loading && !events ? (
        <span role="status">Loading upcoming events…</span>
      ) : !events ? null : upcoming.length > 0 ? (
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
                {canCreate && (
                  <EventActions
                    event={event}
                    orgId={orgId}
                    onRefresh={onLifecycleRefresh}
                  />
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
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenCreate}>
              <Plus size={16} aria-hidden="true" /> Create Event
            </button>
          ) : (
            <span className="small muted">Ask a full-access officer to create one.</span>
          )}
        </div>
      )}
    </section>
  )
}
