import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, History, Megaphone, QrCode, ScanLine } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { manilaDate, manilaTimestamp } from '../lib/attendanceDate'
import { studentEvents, type StudentEvent } from '../lib/studentEvents'
import { supabase } from '../lib/supabase'
import { SESSION_LABELS, type UserProfile, type Announcement, type AttendanceRecord, type Notification } from '../lib/types'
import './campus-home.css'

const filters = ['All', 'Announcements', 'Events'] as const
type Post = Pick<Announcement, 'id' | 'title' | 'message' | 'priority' | 'created_at' | 'event_id'>
type Reminder = Pick<Notification, 'id' | 'title' | 'message'>
type Scan = Pick<AttendanceRecord, 'id' | 'event_id' | 'session_type' | 'scan_time' | 'status'>

export default function DashboardPage() {
  const { profile, scanner, session } = useAuth()
  if (!profile) return <p role="status">Loading your campus feed…</p>
  return <CampusHome key={`${profile.org_id}:${profile.id}`} profile={profile}
    canScan={!!scanner && scanner.auth_user_id === session?.user.id} />
}

function CampusHome({ profile, canScan }: { profile: UserProfile; canScan: boolean }) {
  const [filter, setFilter] = useState<typeof filters[number]>('All')
  const [posts, setPosts] = useState<Post[] | null>()
  const [events, setEvents] = useState<StudentEvent[] | null>()
  const [total, setTotal] = useState(0)
  const [notes, setNotes] = useState<Reminder[]>([])
  const [noteError, setNoteError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const { org_id, id } = profile

  useEffect(() => {
    let active = true
    setPosts(undefined)
    setEvents(undefined)
    void supabase.from('announcements').select('id,title,message,priority,created_at,event_id')
      .eq('org_id', org_id).order('created_at', { ascending: false }).limit(10)
      .then(({ data, error }) => {
        if (active) setPosts(error ? null : data ?? [])
      })
    void studentEvents(profile).then(({ data, count, error }) => {
      if (!active) return
      setTotal(count ?? data?.length ?? 0)
      const today = manilaDate()
      setEvents(error ? null : [...(data ?? [])].reverse().filter(event =>
        event.event_date >= today && !['completed', 'cancelled'].includes(event.status?.toLowerCase() ?? '')
      ).slice(0, 8))
    })
    void supabase.from('notifications').select('id,title,message').eq('org_id', org_id)
      .eq('user_id', id).eq('type', 'event').eq('is_read', 0).order('created_at', { ascending: false }).limit(5)
      .then(({ data, error }) => {
        if (!active) return
        setNoteError(!!error)
        setNotes(data ?? [])
      })
    return () => { active = false }
  }, [profile, org_id, id, attempt])

  async function markRead() {
    setSaving(true)
    const { error } = await supabase.from('notifications').update({ is_read: 1 })
      .eq('org_id', org_id).eq('user_id', id).eq('type', 'event').in('id', notes.map(note => note.id))
    setSaving(false)
    setNoteError(!!error)
    if (error) return
    setNotes([])
    window.dispatchEvent(new Event('atenza:notifications-read'))
  }

  function postCard(post: Post) {
    return <article className="home-paper" key={post.id}>
      <div className="home-row home-meta">
        <Megaphone /> Announcement
        {post.priority === 'urgent' && <strong className="badge status-absent">Urgent</strong>}
        {post.priority === 'high' && <strong className="badge status-late">High priority</strong>}
        {post.created_at && <time dateTime={post.created_at}>{manilaTimestamp(post.created_at)}</time>}
      </div>
      <h2>{post.title}</h2>
      {post.message && <p className="home-message">{post.message}</p>}
      {post.event_id && <Link to={`/events/${encodeURIComponent(post.event_id)}`}>View event</Link>}
    </article>
  }

  const showPosts = filter !== 'Events'
  const showEvents = filter !== 'Announcements'
  const urgent = posts?.filter(post => post.priority === 'urgent') ?? []
  const recent = posts?.filter(post => post.priority !== 'urgent') ?? []
  const retry = <button className="btn" onClick={() => setAttempt(n => n + 1)}>Retry</button>
  return <div className="campus-home">
    <div className="home-row">
      <h1>Campus feed</h1>
      {canScan && <Link className="btn" to="/scan"><ScanLine />Scan attendance</Link>}
    </div>
    <div className="home-filters" role="group" aria-label="Filter campus feed">
      {filters.map(name => <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}</button>)}
    </div>
    {showPosts && posts === undefined && <p role="status">Loading announcements…</p>}
    {showPosts && posts === null && <p role="alert">Couldn’t load announcements. {retry}</p>}
    {showPosts && posts?.length === 0 && <p className="home-meta">No announcements yet.</p>}
    {showPosts && urgent.map(postCard)}
    {showPosts && !urgent.length && recent.slice(0, 1).map(postCard)}
    {showEvents && <section className="home-paper" aria-label="Upcoming events">
      <div className="home-row"><h2>Up next</h2><Link to="/events">All events</Link></div>
      {events === undefined ? <p role="status">Loading events…</p> : events === null ?
        <p role="alert">Couldn’t load events. {retry}</p> : events.length === 0 ?
        <p>No upcoming events scheduled.</p> : events.slice(0, filter === 'All' ? 1 : 8).map(event => (
          <article key={event.id} className="home-event">
            <h3>{event.event_name}</h3>
            <div className="home-row home-meta"><CalendarDays />{event.event_date} · {event.venue || 'Venue to be confirmed'}</div>
            {event.has_am_session === 1 && <p>AM check-in: {event.am_timein_start || 'TBA'} – {event.am_timein_cutoff || 'TBA'}</p>}
            {event.has_pm_session === 1 && <p>PM check-in: {event.pm_timein_start || 'TBA'} – {event.pm_timein_cutoff || 'TBA'}</p>}
            <div className="home-row">
              <Link className="btn btn-primary" to={`/my-qr?event_id=${encodeURIComponent(event.event_id)}`}><QrCode />My ID</Link>
              <Link to={`/events/${encodeURIComponent(event.event_id)}`}>Event details</Link>
            </div>
          </article>
        ))}
    </section>}
    {showEvents && notes.length > 0 && <aside className="home-paper">
      <h2>Your event reminders</h2>
      {notes.map(note => <p key={note.id}><strong>{note.title}</strong> {note.message}</p>)}
      <button className="btn" disabled={saving} onClick={() => void markRead()}>Mark these reminders as read</button>
    </aside>}
    {showEvents && noteError && <p role="alert">Couldn’t update your reminders. {retry}</p>}
    {showPosts && recent.slice(urgent.length ? 0 : 1).map(postCard)}
    {showPosts && <Link to="/announcements">All announcements</Link>}
    <Attendance profile={profile} total={events ? total : null} />
  </div>
}

export function Attendance({ profile, total }: { profile: UserProfile; total: number | null }) {
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [records, setRecords] = useState<Scan[] | null>()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const { org_id, student_id } = profile
  useEffect(() => {
    if (!open) return
    let active = true
    setRecords(undefined)
    void Promise.all([
      supabase.from('attendance_summary').select('overall_status').eq('org_id', org_id).eq('student_id', student_id),
      supabase.from('attendance').select('id,event_id,session_type,scan_time,status').eq('org_id', org_id)
        .eq('student_id', student_id).order('scan_time', { ascending: false }).limit(10),
    ]).then(([summary, scans]) => {
      if (!active) return
      if (summary.error || scans.error) return setRecords(null)
      const statuses: Record<string, number> = {}
      for (const row of summary.data ?? []) {
        const status = String(row.overall_status).toLowerCase()
        statuses[status] = (statuses[status] ?? 0) + 1
      }
      setCounts(statuses)
      setRecords(scans.data ?? [])
    })
    return () => { active = false }
  }, [open, attempt, org_id, student_id])
  return <details className="home-paper" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><History /> My attendance</summary>
    {records === undefined ? <p role="status">Loading attendance…</p> : records === null ?
      <p role="alert">Couldn’t load your attendance. <button className="btn" onClick={() => setAttempt(n => n + 1)}>Retry</button></p> : <>
        <p>Total events: {total ?? '—'}</p>
        <div className="home-row">{['Present', 'Late', 'Incomplete', 'Absent'].map(label =>
          <span key={label}>{label}: <b>{counts[label.toLowerCase()] ?? 0}</b></span>)}</div>
        <h2>Recent scans</h2>
        {!records.length && <p>Your scans will appear here after your first event.</p>}
        {records.map(record => <div className="home-event" key={record.id}>
          <strong>{record.event_id} · {SESSION_LABELS[record.session_type] ?? record.session_type}</strong>
          <p>{manilaTimestamp(record.scan_time)} · {record.status}</p>
        </div>)}
      </>}
  </details>
}
