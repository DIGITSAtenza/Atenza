import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import type { Notification } from '../lib/types'
import { manilaTimestamp } from '../lib/attendanceDate'

export default function NotificationsPage() {
  const { profile } = useAuth()
  const [items, setItems] = useState<Notification[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    if (!profile) return
    const { data, error: e } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(30)
    if (e) setError(e.message)
    else setItems(data ?? [])
  }

  useEffect(() => {
    void load()
  }, [profile?.id])

  async function markAllRead() {
    if (!profile) return
    await supabase.from('notifications').update({ is_read: 1 }).eq('user_id', profile.id)
    window.dispatchEvent(new Event('atenza:notifications-read'))
    setItems((prev) => (prev ?? []).map((n) => ({ ...n, is_read: 1 })))
  }

  const unread = (items ?? []).filter((n) => !n.is_read).length

  return (
    <div className="campus-task campus-inbox">
      <section className="task-heading">
        <div>
          <h1>Notifications</h1>
          <p className="welcome-sub">Announcement and attendance updates</p>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" type="button" onClick={() => void markAllRead()} disabled={unread === 0}>
            Mark all read
          </button>
          <Link to="/announcements" className="btn btn-primary">Announcements</Link>
        </div>
      </section>

      {error && <div className="flash-message flash-danger" role="alert">{error}</div>}

      <section className="events-section">
        <div className="section-header">
          <h2>Recent</h2>
          <span className="badge badge-muted">{items ? `${unread} unread / ${items.length} total` : '—'}</span>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {!items ? (
            <p className="small muted">Loading…</p>
          ) : items.length === 0 ? (
            <div className="empty-state">
              <p>No notifications yet.</p>
            </div>
          ) : (
            items.map((n) => (
              <article key={n.id}>
                <div className="task-heading">
                  {!n.is_read && <span className="badge badge-warning">Unread</span>}
                  <strong>
                    {n.link ? <Link to={n.link} style={{ color: 'var(--maroon)' }}>{n.title}</Link> : n.title}
                  </strong>
                  <small>{manilaTimestamp(n.created_at)}</small>
                </div>
                {n.message && <p className="small muted" style={{ margin: '4px 0 0' }}>{n.message}</p>}
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  )
}
