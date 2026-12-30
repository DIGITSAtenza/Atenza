import { useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Bookmark, CalendarDays, Heart, MapPin, Pin, QrCode, ScanLine, Wallet, X } from 'lucide-react'
import Poster from '../../preview/Poster'
import { FINANCE_ENABLED } from '../../lib/features'
import { manilaDate, manilaTimestamp } from '../../lib/attendanceDate'
import type { StudentEvent } from '../../lib/studentEvents'
import type { UserProfile } from '../../lib/types'
import Modal from '../../components/Modal'
import { useCampusFeed } from './useCampusFeed'
import { useNotifications } from '../notifications/NotificationProvider'
import { canShowEmptyFeed, composeFeed, selectFeedEntries } from './model'
import type { FeedPost } from './model'
import { CampusFeedContext } from './context'

const filters = ['All', 'Announcements', 'Events', 'Saved'] as const
const dateLabel = (day: string) => new Date(`${day}T12:00:00+08:00`).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' })
const eventPath = (event: StudentEvent) => `/events/${encodeURIComponent(event.event_id)}`

function useMarks(key: string) {
  const [marks, setMarks] = useState<string[]>(() => {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(key) || '[]')
      return Array.isArray(ids) ? ids.filter((value): value is string => typeof value === 'string') : []
    } catch { return [] }
  })
  function toggle(id: string) {
    const next = marks.includes(id) ? marks.filter((value) => value !== id) : [...marks, id]
    setMarks(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep this interaction for the current session. */ }
  }
  return { marks, toggle }
}

export function CampusFeed({ profile, canScan, onEventCount }: {
  profile: UserProfile
  canScan: boolean
  onEventCount: (count: number | null) => void
}) {
  const { rightRail, orgName, digits } = useContext(CampusFeedContext)
  const [params, setParams] = useSearchParams()
  const filter = params.get('view') ?? 'All'
  const postId = params.get('post')
  const data = useCampusFeed(profile)
  const reminderList = useNotifications('reminders')
  const scope = `atenza-feed:${profile.org_id}:${profile.id}`
  const saved = useMarks(`${scope}:saved`)
  const likes = useMarks(`${scope}:likes`)
  const [expanded, setExpanded] = useState<StudentEvent>()
  const today = manilaDate()
  const composition = composeFeed(data.announcements.data ?? null, data.events.data ?? null, today)
  const posts = data.announcements.data
  const events = data.events.data
  const visible = selectFeedEntries(composition, filter, saved.marks, postId)
  const logo = digits ? '/img/digits-nav-logo.svg' : '/atenza.svg'

  useEffect(() => {
    if (events !== undefined) { onEventCount(events ? data.events.count ?? events.length : null) }
  }, [data.events.count, events, onEventCount])

  const retryAnnouncement = <button type="button" className="btn" onClick={data.retryAnnouncements}>Retry</button>
  const retryEvents = <button type="button" className="btn" onClick={data.retryEvents}>Retry</button>
  const art = (event: StudentEvent) => <Poster title={event.event_name} organization={digits ? 'DIGITS / LNU' : orgName} year={event.event_date.slice(0, 4)} />
  const upcoming = composition.upcoming
  const first = composition.first
  const reminders = reminderList.items ?? []
  const noReminders = reminderList.items?.length === 0 && !reminderList.failed
  const empty = canShowEmptyFeed(filter, data.announcements.data, data.events.data, visible.length, postId)

  const side = <>
    <section className="campus-panel">
      <div className="feed-line"><h2>Upcoming events</h2><Link to="/events">See all</Link></div>
      {events === undefined ? <p role="status">Loading events…</p> : events === null ? <p>Couldn’t load events. {retryEvents}</p> : !first && <p>No upcoming events scheduled.</p>}
      {upcoming.slice(0, 3).map((event) => <Link className="campus-event" to={eventPath(event)} key={event.id}>
        <time className="campus-date" dateTime={event.event_date}><small>{dateLabel(event.event_date).slice(0, 3).toUpperCase()}</small><b>{event.event_date.slice(-2)}</b></time>
        <span><b>{event.event_name}</b><small>{(event.has_am_session ? event.am_timein_start : event.pm_timein_start)?.slice(0, 5) || 'Time TBA'} · {event.venue || 'Venue TBA'}</small></span>
      </Link>)}
    </section>
    <section className="campus-panel">
      <h2>Reminders</h2>
      {!reminderList.items && !reminderList.failed && <p role="status">Loading reminders…</p>}
      {reminderList.failed && <p role="alert">Couldn’t load reminders. <button type="button" className="btn" onClick={reminderList.refresh}>Retry</button></p>}
      {reminderList.readError && <p role="alert">Couldn’t update reminders. Please try again.</p>}
      {reminders.map((reminder) => <Link key={reminder.id} className="campus-event" to="/notifications"><CalendarDays /><span><b>{reminder.title}</b><small>{reminder.message}</small></span></Link>)}
      {reminders.length > 0 && <button type="button" className="feed-read" disabled={reminderList.saving} onClick={() => void reminderList.markRead()}>Mark these reminders as read</button>}
      {noReminders && first && <Link className="campus-event" to={eventPath(first)}><CalendarDays /><span><b>{first.event_name} · {dateLabel(first.event_date)}</b><small>Have your ID ready for attendance.</small></span></Link>}
      {FINANCE_ENABLED && <Link className="campus-event" to="/finance/desk"><Wallet /><span><b>Semester clearance</b><small>Check your financial standing.</small></span></Link>}
      {!FINANCE_ENABLED && noReminders && !first && <p>No reminders right now.</p>}
    </section>
    <small>{orgName} · {today.slice(0, 4)}</small>
  </>

  return <div className="live-feed">
    <div className="feed-line"><h1>Campus feed</h1>{canScan && (
      <Link className="feed-scan" to="/scan" aria-label="Scan attendance">
        <ScanLine aria-hidden="true" /><span>Scan<span className="scan-context"> attendance</span></span>
      </Link>
    )}</div>
    <div className="feed-filters" role="group" aria-label="Filter campus feed">
      {filters.map((value) => <button type="button" key={value} aria-pressed={!postId && filter === value} onClick={() => setParams(value === 'All' ? {} : { view: value }, { replace: true })}>{value}</button>)}
    </div>
    {posts === undefined && events === undefined && <p role="status">Loading campus feed…</p>}
    {posts === undefined && events !== undefined && <p role="status">Loading announcements…</p>}
    {events === undefined && posts !== undefined && <p role="status">Loading events…</p>}
    {posts === null && <p role="alert">Couldn’t load announcements. {retryAnnouncement}</p>}
    {events === null && <p role="alert">Couldn’t load events. {retryEvents}</p>}
    {empty && <div className="campus-panel">{postId ? 'Announcement no longer available.' : filter === 'Saved' ? 'Bookmark an event or announcement to find it here on this device.' : 'No updates here yet.'}</div>}
    {visible.map(({ key, event, post }: { key: string; event?: StudentEvent; post?: FeedPost }) => {
      const featured = !post && event === first
      const bookmarked = saved.marks.includes(key)
      const liked = likes.marks.includes(key)
      return <article key={key} className="feed-post campus-panel">
        <div className="feed-byline">
          <img className="campus-org" src={logo} alt="" />
          <div><b>{orgName} Official <BadgeCheck /></b><small>{post ? `${post.created_at ? `${manilaTimestamp(post.created_at)} · ` : ''}Announcement` : 'Event'}</small></div>
          {featured && <span className="feed-pin"><Pin aria-hidden="true" /><span>Pinned</span></span>}
          {post && post.priority !== 'normal' && <span className="feed-pin">{post.priority}</span>}
          <button type="button" aria-pressed={bookmarked} aria-label={bookmarked ? 'Remove from saved' : 'Save post'} onClick={() => saved.toggle(key)}><Bookmark fill={bookmarked ? 'currentColor' : 'none'} /></button>
        </div>
        <div className="feed-copy"><h2>{post?.title ?? event?.event_name}</h2><p>{post ? post.message : event?.description}</p></div>
        {featured && event && <button type="button" className="feed-art" aria-label="Expand event poster" onClick={() => setExpanded(event)}>{art(event)}</button>}
        {event && <div className="feed-event feed-line">
          <div><b><CalendarDays />{dateLabel(event.event_date)}</b><small><MapPin />{event.venue || 'Venue to be confirmed'}</small></div>
          <Link className="btn btn-primary" to={eventPath(event)}>View event <ArrowRight /></Link>
        </div>}
        <div className="feed-actions feed-line">
          <button type="button" aria-pressed={liked} onClick={() => likes.toggle(key)}><Heart fill={liked ? 'currentColor' : 'none'} />{liked ? 'Liked' : 'Like'}</button>
          {event && upcoming.includes(event) ? <Link to={`/my-qr?event_id=${encodeURIComponent(event.event_id)}`}><QrCode />Show QR</Link> : <Link to="/announcements">All announcements</Link>}
        </div>
      </article>
    })}
    {rightRail && createPortal(side, rightRail)}
    <div className="feed-mobile-side">{side}</div>
    {expanded && <Modal titleId="poster-title" dismiss={() => setExpanded(undefined)}><div className="modal-content feed-expanded">
      <div className="feed-line"><h2 id="poster-title">{expanded.event_name}</h2><button type="button" aria-label="Close poster" className="campus-round" onClick={() => setExpanded(undefined)}><X /></button></div>
      {art(expanded)}
    </div></Modal>}
  </div>
}
