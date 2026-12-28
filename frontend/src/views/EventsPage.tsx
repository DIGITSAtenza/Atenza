import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, ChevronRight, MapPin, Plus, QrCode } from 'lucide-react'
import { Attendance } from '../features/dashboard/Attendance'
import './campus-home.css'
import './campus-events.css'
import { useAuth } from '../context/AuthContext'
import CreateEventDialog from '../features/events/CreateEventDialog'
import { FINANCE_ENABLED } from '../lib/features'
import { supabase } from '../lib/supabase'
import { manilaDate } from '../lib/attendanceDate'
import type { AttendanceEvent } from '../lib/types'
import { canCreateEvents, canUseOfficerTools } from '../lib/types'

const STATUS_TABS = ['all', 'upcoming', 'active', 'completed', 'cancelled'] as const
const periods = ['Today', 'Upcoming', 'Past', 'All'] as const
const month = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'Asia/Manila' })

export default function EventsPage() {
  const { profile, roles } = useAuth()
  const canCreate = canCreateEvents(profile, roles)
  const officer = canUseOfficerTools(profile, roles)
  const [params, setParams] = useSearchParams()
  const [failed, setFailed] = useState(false)
  const [reload, setReload] = useState(0)

  const [events, setEvents] = useState<AttendanceEvent[] | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [showForm, setShowForm] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (!canCreate || !location.state?.createEvent) { return }
    setShowForm(true)
    void navigate('/events', { replace: true, state: null })
  }, [canCreate, location.state, navigate])
  const orgId = profile?.org_id
  useEffect(() => {
    if (!orgId) { return }
    let active = true
    setFailed(false)
    setEvents(null)
    void supabase.from('events').select('*', { count: 'exact' }).eq('org_id', orgId)
      .order('event_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data, count, error }) => {
        if (!active) { return }
        setTotal(count)
        if (error) { setFailed(true) }
        else { setEvents(data ?? []) }
      })
    return () => { active = false }
  }, [orgId, reload])

  const today = manilaDate()
  const period = periods.find(p => p === params.get('period')) ??
    (events?.some(e => e.event_date === today) ? 'Today' : 'Upcoming')
  const status = STATUS_TABS.find(s => s === params.get('status')) ?? 'all'
  const filtered = (events ?? []).filter(e => {
    if (status !== 'all' && (e.status ?? 'upcoming') !== status) { return false }
    if (period === 'Today') { return e.event_date === today }
    if (period === 'Upcoming') { return e.event_date > today }
    if (period === 'Past') { return e.event_date < today }
    return true
  })
  if (period === 'Upcoming') { filtered.sort((a, b) => a.event_date.localeCompare(b.event_date)) }

  return (
    <div className="campus-home campus-events">
      <div className="home-row">
          <h1>Events</h1>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
              <Plus /> Create event
            </button>
          )}
      </div>
      <div role="group" className="home-filters" aria-label="Event dates">
        {periods.map(p => <button type="button" key={p} aria-pressed={period === p}
          onClick={() => setParams({ period: p, status }, { replace: true })}>{p}</button>)}
      </div>
      <section className="home-paper" aria-label="Event list">
        <div className="home-row">
          <h2>{period === 'Today' ? 'Today’s events' : `${period} events`}</h2>
          <select aria-label="Event status" value={status}
            onChange={e => setParams({ period, status: e.target.value }, { replace: true })}>
            {STATUS_TABS.map(s => <option key={s} value={s}>{s === 'all' ? 'All statuses' : s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
        {failed ? <p role="alert">Couldn’t load events. <button type="button" className="btn" onClick={() => setReload(n => n + 1)}>Retry</button></p> : !events ? (
          <p role="status">Loading events…</p>
        ) : filtered.length === 0 ? (
          <p role="status">{events.length ? <>No matches. <button type="button" className="btn" onClick={() => setParams({ period: 'All' }, { replace: true })}>Show all events</button></> : 'No events have been posted yet.'}</p>
        ) : (
          filtered.map(e => <article className="calendar-entry" key={e.id}>
            <Link className="calendar-link" to={`/events/${encodeURIComponent(e.event_id)}${location.search}`}>
              <time className="campus-date" dateTime={e.event_date}>
                <small>{month.format(new Date(`${e.event_date}T00:00:00+08:00`))}</small><b>{e.event_date.slice(-2)}</b>
              </time>
              <span>
                <b>{e.event_name}</b>
                <small><MapPin /> {e.venue || 'Venue to be confirmed'}</small>
                <small>{e.event_date.slice(0, 4)} · {e.event_id}</small>
                <small>{[e.has_am_session && `AM ${e.am_timein_start || 'TBA'}`, e.has_pm_session && `PM ${e.pm_timein_start || 'TBA'}`].filter(Boolean).join(' · ')}</small>
              </span>
              <ChevronRight />
            </Link>
            <div className="home-row">
              <span className={`status-badge status-${e.status ?? 'upcoming'}`}>{e.status ?? 'upcoming'}</span>
              {e.event_date >= today && !['completed', 'cancelled'].includes(e.status ?? '') &&
                <Link className="btn" aria-label={`My ID for ${e.event_name}`} to={`/my-qr?event_id=${encodeURIComponent(e.event_id)}`}><QrCode />My ID</Link>}
            </div>
          </article>)
        )}
      </section>
      {profile && <Attendance profile={profile} total={total} />}
      {officer && <nav className="home-row" aria-label="Event tools">
        <Link to="/officer">Management center</Link>
        <Link to="/archive"><Archive /> Archive</Link>
        {canCreate && FINANCE_ENABLED && <Link to="/finance">Event contributions</Link>}
      </nav>}

      {canCreate && profile && (
        <CreateEventDialog owner={profile} open={showForm} onDismiss={() => setShowForm(false)}
          onCreated={() => {
            setParams({ period: 'All' }, { replace: true })
            setReload(n => n + 1)
          }} />
      )}
    </div>
  )
}
