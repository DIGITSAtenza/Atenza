import { Link } from 'react-router-dom'
import { manilaTimestamp } from '../../lib/attendanceDate'
import type { Notification } from '../../lib/types'

interface NotificationListProps {
  items: Notification[]
  emptyMessage?: string
}

export default function NotificationList({
  items,
  emptyMessage = 'No notifications yet.',
}: NotificationListProps) {
  if (items.length === 0) {
    return (
      <div className="empty-state">
        <p>{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div className="notification-list">
      {items.map((n) => (
        <article
          key={n.id}
          className={`notification-item${n.is_read ? '' : ' notification-item--unread'}`}
        >
          <div className="notification-item__head">
            <div className="notification-item__title">
              {!n.is_read && <span className="badge badge-warning">Unread</span>}
              <strong>
                {n.link ? (
                  <Link to={n.link} style={{ color: 'var(--campus-accent, var(--maroon))' }}>
                    {n.title}
                  </Link>
                ) : (
                  n.title
                )}
              </strong>
            </div>
            <small className="muted">{manilaTimestamp(n.created_at)}</small>
          </div>
          {n.message && <p className="notification-item__body">{n.message}</p>}
        </article>
      ))}
    </div>
  )
}
