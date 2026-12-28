import { useState } from 'react'
import { Link } from 'react-router-dom'
import NotificationList from '../features/notifications/NotificationList'
import { useNotifications } from '../features/notifications/NotificationProvider'

type Filter = 'all' | 'unread'

export default function NotificationsPage() {
  const [filter, setFilter] = useState<Filter>('all')
  const inbox = useNotifications(filter)
  const { items, unread, saving, markRead } = inbox

  return (
    <div className="campus-task campus-inbox">
      <section className="task-heading">
        <div>
          <h1>Notifications</h1>
          <p className="welcome-sub">Announcement and attendance updates</p>
        </div>
        <div className="header-actions">
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => { void markRead() }}
            disabled={saving || unread === 0}
          >
            {saving ? 'Updating…' : 'Mark all read'}
          </button>
          <Link to="/announcements" className="btn btn-primary">Announcements</Link>
        </div>
      </section>

      <div className="task-tabs" role="group" aria-label="Filter notifications">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          All recent
        </button>
        <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>
          Unread ({unread ?? '—'})
        </button>
      </div>

      <section className="events-section">
        <div className="section-header">
          <h2>{filter === 'unread' ? 'Unread notifications' : 'Recent notifications'}</h2>
          <span className="badge badge-muted">
            {unread === null || !items ? '—' : `${unread} unread / ${items.length} ${filter === 'all' ? 'recent' : 'shown'}`}
          </span>
        </div>
        <NotificationList inbox={inbox} unreadOnly={filter === 'unread'} />
      </section>
    </div>
  )
}
