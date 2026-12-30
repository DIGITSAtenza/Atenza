import { useAuth } from '../context/AuthContext'
import NotificationList from '../features/notifications/NotificationList'
import { useNotifications } from '../features/notifications/NotificationProvider'
import { canPostAnnouncements } from '../lib/types'
import AnnouncementComposer from '../features/announcements/AnnouncementComposer'
import AnnouncementFeed from '../features/announcements/AnnouncementFeed'
import { useAnnouncements } from '../features/announcements/useAnnouncements'

export default function AnnouncementsPage() {
  const { profile, roles } = useAuth()
  const canPost = canPostAnnouncements(profile, roles)
  const inbox = useNotifications('all')
  const announcements = useAnnouncements(profile, inbox.refresh)

  return (
    <div className="campus-task campus-inbox">
      <section className="task-heading">
        <div>
          <h1>Announcements</h1>
        </div>
        <div className="header-actions">
          {announcements.browserNotifications === 'default' && (
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => { void announcements.requestBrowserNotifications() }}
            >
              Enable notifications
            </button>
          )}
          {announcements.browserNotifications === 'granted' && (
            <span className="badge badge-muted" role="status">Notifications enabled</span>
          )}
          {announcements.browserNotifications === 'denied' && (
            <span className="small muted" role="status">Browser notifications blocked</span>
          )}
          {canPost && (
            <button
              className="btn btn-primary"
              type="button"
              onClick={announcements.openComposer}
            >
              New announcement
            </button>
          )}
        </div>
      </section>

      {announcements.notificationFeedback && (
        <div className="flash-message flash-success" role="status">
          {announcements.notificationFeedback}
        </div>
      )}
      {announcements.notice && (
        <div className="flash-message flash-success" role="status">
          {announcements.notice}
        </div>
      )}

      <AnnouncementFeed
        items={announcements.items}
        loading={announcements.loading}
        error={announcements.itemsError}
        onRetry={() => { void announcements.reload() }}
      />

      <section className="events-section">
        <div className="section-header">
          <h2>Your notifications</h2>
          <span className="badge badge-muted">{inbox.unread ?? '—'} unread</span>
          <button
            className="btn btn-sm btn-ghost"
            type="button"
            disabled={inbox.saving || inbox.unread === 0}
            onClick={() => { void inbox.markRead() }}
          >
            {inbox.saving ? 'Updating…' : 'Mark all read'}
          </button>
        </div>
        <NotificationList inbox={inbox} />
      </section>

      {canPost && announcements.showComposer && (
        <AnnouncementComposer
          draft={announcements.draft}
          events={announcements.events}
          eventsError={announcements.eventsError}
          error={announcements.composerError}
          saving={announcements.saving}
          onChange={announcements.updateDraft}
          onSubmit={announcements.submit}
          onClose={announcements.closeComposer}
          onRetryEvents={() => { void announcements.reload() }}
        />
      )}
    </div>
  )
}
