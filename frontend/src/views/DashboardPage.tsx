import { useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Bookmark, CalendarDays, Heart, History, MapPin, Pin, QrCode, ScanLine, Wallet, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { FeedContext } from '../components/FeedTools'
import Modal from '../components/Modal'
import Poster from '../preview/Poster'
import { manilaDate, manilaTimestamp } from '../lib/attendanceDate'
import { FINANCE_ENABLED } from '../lib/features'
import { studentEvents } from '../lib/studentEvents'
import type { StudentEvent } from '../lib/studentEvents'
import { supabase } from '../lib/supabase'
import { SESSION_LABELS } from '../lib/types'
import type { Announcement, AttendanceRecord, Notification, UserProfile } from '../lib/types'
import './campus-home.css'

const filters = ['All', 'Announcements', 'Events', 'Saved']
type Post = Pick<Announcement, 'id' | 'title' | 'message' | 'priority' | 'created_at' | 'event_id'>
type Reminder = Pick<Notification, 'id' | 'title' | 'message'>
type Scan = Pick<AttendanceRecord, 'id' | 'event_id' | 'session_type' | 'scan_time' | 'status'>
type Entry = { key: string; event?: StudentEvent; post?: Post }
const dateLabel = (day:string) => new Date(`${day}T12:00:00+08:00`).toLocaleDateString('en-US',{timeZone:'Asia/Manila',year:'numeric',month:'long',day:'numeric'})
const eventPath = (e:StudentEvent) => `/events/${encodeURIComponent(e.event_id)}`

function useMarks(key:string) {
  const [marks,setMarks] = useState<string[]>(()=>{
    try {
      const ids:unknown = JSON.parse(localStorage.getItem(key) || '[]')
      return Array.isArray(ids) ? ids.filter((x):x is string => typeof x === 'string') : []
    } catch { return [] }
  })
  function toggle(id:string) {
    const next = marks.includes(id) ? marks.filter(x=>x!==id) : [...marks,id]
    setMarks(next)
    try { localStorage.setItem(key,JSON.stringify(next)) } catch { /* Session only. */ }
  }
  return { marks, toggle }
}

export default function DashboardPage() {
  const { profile, scanner, session } = useAuth()
  if (!profile) { return <p role="status">Loading your campus feed…</p> }
  return <CampusHome key={`${profile.org_id}:${profile.id}`} profile={profile}
    canScan={!!scanner && scanner.auth_user_id === session?.user.id} />
}

function CampusHome({ profile, canScan }: { profile: UserProfile; canScan: boolean }) {
  const {rightRail,orgName,digits} = useContext(FeedContext)
  const [params,setParams] = useSearchParams()
  const filter = params.get('view') ?? 'All'
  const postId = params.get('post')
  const [posts,setPosts] = useState<Post[] | null>()
  const [events,setEvents] = useState<StudentEvent[] | null>()
  const [total,setTotal] = useState(0)
  const [notes,setNotes] = useState<Reminder[]>([])
  const [noteError,setNoteError] = useState(false)
  const [saving,setSaving] = useState(false)
  const [attempt,setAttempt] = useState(0)
  const [expanded,setExpanded] = useState<StudentEvent>()
  const { org_id, id } = profile
  const scope = `atenza-feed:${org_id}:${id}`
  const saved = useMarks(`${scope}:saved`)
  const likes = useMarks(`${scope}:likes`)
  useEffect(()=>{
    let active = true
    setPosts(undefined)
    setEvents(undefined)
    void supabase.from('announcements').select('id,title,message,priority,created_at,event_id')
      .eq('org_id',org_id).order('created_at',{ascending:false}).limit(50).then(({data,error})=>{
        if (active) { setPosts(error ? null : data ?? []) }
      })
    void studentEvents(profile).then(({data,count,error})=>{
      if (!active) { return }
      setTotal(count ?? data?.length ?? 0)
      setEvents(error ? null : [...data].reverse())
    })
    void supabase.from('notifications').select('id,title,message').eq('org_id',org_id).eq('user_id',id)
      .eq('type','event').eq('is_read',0).order('created_at',{ascending:false}).limit(5).then(({data,error})=>{
        if (active) { setNotes(data ?? []); setNoteError(!!error) }
      })
    return ()=>{active=false}
  },[profile,org_id,id,attempt])

  async function markRead() {
    setSaving(true)
    const {error} = await supabase.from('notifications').update({is_read:1}).eq('org_id',org_id)
      .eq('user_id',id).eq('type','event').in('id',notes.map(note=>note.id))
    setSaving(false)
    setNoteError(!!error)
    if (!error) { setNotes([]); window.dispatchEvent(new Event('atenza:notifications-read')) }
  }

  const today = manilaDate()
  const upcoming = (events ?? []).filter(e=>e.event_date >= today && !['completed','cancelled'].includes(e.status ?? ''))
  const first = upcoming[0]
  const announcements: Entry[] = (posts ?? []).map(post=>({key:`post:${post.id}`,post,event:events?.find(e=>e.event_id===post.event_id)}))
  const calendar: Entry[] = upcoming.map(event=>({key:`event:${event.event_id}`,event}))
  const all = [...announcements.filter(a=>a.post?.priority==='urgent'), ...calendar.slice(0,1),
    ...announcements.filter(a=>a.post?.priority!=='urgent'), ...calendar.slice(1)]
  const visible = postId ? announcements.filter(a=>String(a.post?.id)===postId) : filter==='Saved' ? all.filter(a=>saved.marks.includes(a.key)) :
    filter==='Announcements' ? announcements : filter==='Events' ? calendar : all
  const logo = digits ? '/img/digits-nav-logo.svg' : '/atenza.svg'
  const retry = <button type="button" className="btn" onClick={()=>setAttempt(n=>n+1)}>Retry</button>
  const art = (e:StudentEvent) => <Poster title={e.event_name} organization={digits ? 'DIGITS / LNU' : orgName} year={e.event_date.slice(0,4)} />
  const side = <>
    <section className="campus-panel">
      <div className="feed-line"><h2>Upcoming events</h2><Link to="/events">See all</Link></div>
      {events === undefined ? <p role="status">Loading events…</p> : events === null ? <p>Couldn’t load events. {retry}</p> : !first && <p>No upcoming events scheduled.</p>}
      {upcoming.slice(0,3).map(e=><Link className="campus-event" to={eventPath(e)} key={e.id}>
        <time className="campus-date" dateTime={e.event_date}><small>{dateLabel(e.event_date).slice(0,3).toUpperCase()}</small><b>{e.event_date.slice(-2)}</b></time>
        <span><b>{e.event_name}</b><small>{(e.has_am_session ? e.am_timein_start : e.pm_timein_start)?.slice(0,5) || 'Time TBA'} · {e.venue || 'Venue TBA'}</small></span>
      </Link>)}
    </section>
    <section className="campus-panel">
      <h2>Reminders</h2>
      {noteError && <p role="alert">Couldn’t update reminders. {retry}</p>}
      {notes.map(n=><Link key={n.id} className="campus-event" to="/notifications"><CalendarDays /><span><b>{n.title}</b><small>{n.message}</small></span></Link>)}
      {notes.length>0 && <button type="button" className="feed-read" disabled={saving} onClick={()=>{ void markRead() }}>Mark these reminders as read</button>}
      {!notes.length && first && <Link className="campus-event" to={eventPath(first)}><CalendarDays /><span><b>{first.event_name} · {dateLabel(first.event_date)}</b><small>Have your ID ready for attendance.</small></span></Link>}
      {FINANCE_ENABLED && <Link className="campus-event" to="/finance/desk"><Wallet /><span><b>Semester clearance</b><small>Check your financial standing.</small></span></Link>}
      {!FINANCE_ENABLED && !notes.length && !first && !noteError && <p>No reminders right now.</p>}
    </section>
    <small>{orgName} · {today.slice(0,4)}</small>
  </>
  return <div className="live-feed">
    <div className="feed-line"><h1>Campus feed</h1>
      {canScan && <Link className="feed-scan" to="/scan"><ScanLine /> Scan attendance</Link>}
    </div>
    <div className="feed-filters" role="group" aria-label="Filter campus feed">
      {filters.map(f=><button type="button" key={f} aria-pressed={!postId && filter===f} onClick={()=>setParams(f==='All'?{}:{view:f},{replace:true})}>{f}</button>)}
    </div>
    {filter==='attendance' && <div className="campus-home"><Attendance key={filter} profile={profile} total={events?total:null} expanded /></div>}
    {posts===null && <p role="alert">Couldn’t load announcements. {retry}</p>}
    {events===null && <p role="alert">Couldn’t load events. {retry}</p>}
    {posts===undefined || events===undefined ? <p role="status">Loading campus feed…</p> : visible.length===0 && events && posts &&
      <div className="campus-panel">{postId ? 'Announcement no longer available.' : filter==='Saved' ? 'Bookmark an event or announcement to find it here on this device.' : 'No updates here yet.'}</div>}
    {visible.map(({key,event,post})=>{
      const featured = !post && event===first
      const bookmarked = saved.marks.includes(key)
      const liked = likes.marks.includes(key)
      return <article key={key} className="feed-post campus-panel">
        <div className="feed-byline">
          <img className="campus-org" src={logo} alt="" />
          <div><b>{orgName} Official <BadgeCheck /></b><small>{post ? `${post.created_at ? `${manilaTimestamp(post.created_at)} · ` : ''}Announcement` : 'Event'}</small></div>
          {featured && <span className="feed-pin"><Pin />Pinned</span>}
          {post && post.priority !== 'normal' && <span className="feed-pin">{post.priority}</span>}
          <button type="button" aria-pressed={bookmarked} aria-label={bookmarked?'Remove from saved':'Save post'} onClick={()=>saved.toggle(key)}><Bookmark fill={bookmarked?'currentColor':'none'} /></button>
        </div>
        <div className="feed-copy"><h2>{post?.title ?? event?.event_name}</h2><p>{post ? post.message : event?.description}</p></div>
        {featured && event && <button type="button" className="feed-art" aria-label="Expand event poster" onClick={()=>setExpanded(event)}>{art(event)}</button>}
        {event && <div className="feed-event feed-line">
          <div><b><CalendarDays />{dateLabel(event.event_date)}</b><small><MapPin />{event.venue || 'Venue to be confirmed'}</small></div>
          <Link className="btn btn-primary" to={eventPath(event)}>View event <ArrowRight /></Link>
        </div>}
        <div className="feed-actions feed-line">
          <button type="button" aria-pressed={liked} onClick={()=>likes.toggle(key)}><Heart fill={liked?'currentColor':'none'} />{liked?'Liked':'Like'}</button>
          {event && upcoming.includes(event) ? <Link to={`/my-qr?event_id=${encodeURIComponent(event.event_id)}`}><QrCode />Show QR</Link> : <Link to="/announcements">All announcements</Link>}
        </div>
      </article>
    })}
    {rightRail && createPortal(side,rightRail)}
    <div className="feed-mobile-side">{side}</div>
    {filter!=='attendance' && <div className="campus-home"><Attendance profile={profile} total={events?total:null} /></div>}
    {expanded && <Modal titleId="poster-title" dismiss={()=>setExpanded(undefined)}><div className="modal-content feed-expanded">
      <div className="feed-line"><h2 id="poster-title">{expanded.event_name}</h2><button type="button" aria-label="Close poster" className="campus-round" onClick={()=>setExpanded(undefined)}><X /></button></div>
      {art(expanded)}
    </div></Modal>}
  </div>
}

export function Attendance({ profile, total, expanded=false }: { profile: UserProfile; total: number | null; expanded?:boolean }) {
  const [open, setOpen] = useState(expanded)
  const [attempt, setAttempt] = useState(0)
  const [records, setRecords] = useState<Scan[] | null>()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const { org_id, student_id } = profile
  useEffect(() => {
    if (!open) { return }
    let active = true
    setRecords(undefined)
    void Promise.all([
      supabase.from('attendance_summary').select('overall_status').eq('org_id', org_id).eq('student_id', student_id),
      supabase.from('attendance').select('id,event_id,session_type,scan_time,status').eq('org_id', org_id)
        .eq('student_id', student_id).order('scan_time', { ascending: false }).limit(10),
    ]).then(([summary, scans]) => {
      if (!active) { return }
      if (summary.error || scans.error) { return setRecords(null) }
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
  return <details open={open} className="home-paper" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><History /> My attendance</summary>
    {records === undefined ? <p role="status">Loading attendance…</p> : records === null ?
      <p role="alert">Couldn’t load your attendance. <button type="button" className="btn" onClick={() => setAttempt(n => n + 1)}>Retry</button></p> : <>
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
