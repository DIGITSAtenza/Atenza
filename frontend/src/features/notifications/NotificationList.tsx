import { Link } from 'react-router-dom'
import { manilaTimestamp } from '../../lib/attendanceDate'
import type { Notification } from '../../lib/types'
import type { useNotifications } from './NotificationProvider'

interface NotificationListProps {
  inbox: ReturnType<typeof useNotifications>
  unreadOnly?: boolean
}

export default function NotificationList({ inbox, unreadOnly }: NotificationListProps) {
  const { items, unread, failed, readError, markRead, refresh } = inbox
  return (
    <>
      {readError && (
        <div className="flash-message flash-danger" role="alert">
          Couldn’t mark notifications as read.{' '}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void markRead()}>Retry</button>
        </div>
      )}
      {failed && (
        <div className="flash-message flash-danger" role="alert">
          Couldn’t refresh notifications.{' '}
          <button type="button" className="btn btn-sm btn-ghost" onClick={refresh}>Retry</button>
        </div>
      )}
      {!failed && (!items || (unreadOnly && !items.length && unread === null)) && (
        <p className="small muted" role="status">Loading…</p>
      )}
      {items && items.length > 0 && <NotificationRows items={items} />}
      {items?.length === 0 && !failed && (!unreadOnly || unread !== null) && (
        <div className="empty-state">
          {unreadOnly && unread !== 0 ? (
            <p>Couldn’t confirm unread notifications. <button type="button" className="btn btn-sm btn-ghost" onClick={refresh}>Retry</button></p>
          ) : (
            <p>{unreadOnly ? 'All caught up — no unread notifications.' : 'No notifications yet.'}</p>
          )}
        </div>
      )}
    </>
  )
}

function NotificationRows({ items }: { items: Notification[] }) {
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
