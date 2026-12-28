import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import NotificationList from '../features/notifications/NotificationList'
import { supabase } from '../lib/supabase'
import type { Notification } from '../lib/types'

type Filter = 'all' | 'unread'

export default function NotificationsPage() {
  const { profile } = useAuth()
  const [items, setItems] = useState<Notification[] | null>(null)
  const [unreadCount, setUnreadCount] = useState<number | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [markingRead, setMarkingRead] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!profile) {
      return
    }
    setError(null)
    const notifications = supabase.from('notifications')
    const listQuery = notifications
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
    const [list, count] = await Promise.all([
      (filter === 'unread' ? listQuery.eq('is_read', 0) : listQuery).limit(30),
      notifications.select('id', { count: 'exact', head: true }).eq('user_id', profile.id).eq('is_read', 0),
    ])
    if (list.error || count.error) {
      const message = list.error?.message ?? count.error?.message
      setError(`Could not load notifications: ${message}`)
    }
    if (!list.error) {
      setItems(list.data ?? [])
    }
    setUnreadCount(count.error ? null : count.count ?? 0)
  }, [profile, filter])

  useEffect(() => {
    void load()
  }, [load])

  async function markAllRead() {
    if (!profile || markingRead) {
      return
    }
    setMarkingRead(true)
    setError(null)
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: 1 })
      .eq('user_id', profile.id)
    setMarkingRead(false)
    if (updateError) {
      setError(`Could not mark notifications as read: ${updateError.message}. Please retry.`)
      return
    }
    window.dispatchEvent(new Event('atenza:notifications-read'))
    setItems((prev) => (prev ?? []).map((n) => ({ ...n, is_read: 1 })))
    setUnreadCount(0)
  }

  const unread = unreadCount
  const visible = items ?? []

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
            onClick={() => { void markAllRead() }}
            disabled={markingRead || unread === 0}
          >
            {markingRead ? 'Updating…' : 'Mark all read'}
          </button>
          <Link to="/announcements" className="btn btn-primary">Announcements</Link>
        </div>
      </section>

      {error && (
        <div className="flash-message flash-danger" role="alert">
          <span>{error}</span>{' '}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => { void load() }}>
            Retry
          </button>
        </div>
      )}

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
            {unread === null ? '—' : `${unread} unread / ${items?.length ?? 0} ${filter === 'all' ? 'recent' : 'shown'}`}
          </span>
        </div>
        {!items ? (
          <p className="small muted">Loading…</p>
        ) : (
          <NotificationList
            items={visible}
            emptyMessage={
              error
                ? 'Could not load notifications. Retry.'
                : filter === 'unread'
                  ? unread === 0
                    ? 'All caught up — no unread notifications.'
                    : 'Could not confirm unread notifications. Retry.'
                  : 'No notifications yet.'
            }
          />
        )}
      </section>
    </div>
  )
}
