import type { AttendanceEvent } from '../../lib/types'

interface Props {
  event: AttendanceEvent
}

export default function EventSessionWindows({ event }: Props) {
  return (
    <section className="home-paper" aria-label="Session windows">
      <div className="home-row">
        <h2>Session times</h2>
        <small>Philippine time</small>
      </div>
      <div className="session-windows">
        {!!event.has_am_session && (
          <div className="event-card">
            <div className="event-info">
              <h3>Morning</h3>
              <p>
                <span>
                  In: <strong>{event.am_timein_start || '—'}</strong> → cutoff{' '}
                  <strong>{event.am_timein_cutoff || '—'}</strong>
                </span>
              </p>
              <p>
                <span>
                  Out: <strong>{event.am_timeout_start || '—'}</strong> → cutoff{' '}
                  <strong>{event.am_timeout_cutoff || '—'}</strong>
                </span>
              </p>
            </div>
          </div>
        )}
        {!!event.has_pm_session && (
          <div className="event-card">
            <div className="event-info">
              <h3>Afternoon</h3>
              <p>
                <span>
                  In: <strong>{event.pm_timein_start || '—'}</strong> → cutoff{' '}
                  <strong>{event.pm_timein_cutoff || '—'}</strong>
                </span>
              </p>
              <p>
                <span>
                  Out: <strong>{event.pm_timeout_start || '—'}</strong> → cutoff{' '}
                  <strong>{event.pm_timeout_cutoff || '—'}</strong>
                </span>
              </p>
            </div>
          </div>
        )}
        {!event.has_am_session && !event.has_pm_session && (
          <div className="empty-state">
            <p>
              <strong>No sessions configured</strong>
              <br />
              This event has no AM/PM windows.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
