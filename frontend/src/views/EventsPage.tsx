import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, ChevronRight, MapPin, Plus, QrCode, X } from 'lucide-react'
import { Attendance } from '../features/dashboard/Attendance'
import './campus-home.css'
import './campus-events.css'
import { useAuth } from '../context/AuthContext'
import Modal from '../components/Modal'
import { FINANCE_ENABLED } from '../lib/features'
import { supabase } from '../lib/supabase'
import { invalidateStudentEvents } from '../lib/studentEvents'
import { manilaDate } from '../lib/attendanceDate'
import type { AttendanceEvent } from '../lib/types'
import { canCreateEvents, canUseOfficerTools } from '../lib/types'

const DEFAULT_TIMES = {
  am_timein_start: '08:00',
  am_timein_cutoff: '09:00',
  am_timeout_start: '11:30',
  am_timeout_cutoff: '12:30',
  pm_timein_start: '13:00',
  pm_timein_cutoff: '14:00',
  pm_timeout_start: '16:30',
  pm_timeout_cutoff: '17:30',
}

interface EventForm {
  event_name: string
  description: string
  event_date: string
  venue: string
  has_am_session: boolean
  am_timein_start: string
  am_timein_cutoff: string
  am_timeout_start: string
  am_timeout_cutoff: string
  has_pm_session: boolean
  pm_timein_start: string
  pm_timein_cutoff: string
  pm_timeout_start: string
  pm_timeout_cutoff: string
}

const BLANK_FORM: EventForm = {
  event_name: '',
  description: '',
  event_date: '',
  venue: '',
  has_am_session: true,
  ...DEFAULT_TIMES,
  has_pm_session: false,
}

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
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<EventForm>({ ...BLANK_FORM })
  const [showForm, setShowForm] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (!canCreate || !location.state?.createEvent) { return }
    setForm(f => ({ ...f, event_date: f.event_date || manilaDate() }))
    setShowForm(true)
    void navigate('/events', { replace: true, state: null })
  }, [canCreate, location.state, navigate])
  const [saving, setSaving] = useState(false)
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

  function setField<K extends keyof EventForm>(key: K, value: EventForm[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function createEvent(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!form.event_name.trim()) {
      setError('Event name is required.')
      return
    }
    if (!form.event_date) {
      setError('Event date is required.')
      return
    }
    setSaving(true)
    const { error: e2 } = await supabase.rpc('create_event', {
      p_event_name: form.event_name.trim(),
      p_description: form.description.trim(),
      p_event_date: form.event_date,
      p_venue: form.venue.trim(),
      p_has_am: form.has_am_session,
      p_am_timein_start: form.am_timein_start || '08:00',
      p_am_timein_cutoff: form.am_timein_cutoff || '09:00',
      p_am_timeout_start: form.am_timeout_start || '11:30',
      p_am_timeout_cutoff: form.am_timeout_cutoff || '12:30',
      p_has_pm: form.has_pm_session,
      p_pm_timein_start: form.pm_timein_start || '13:00',
      p_pm_timein_cutoff: form.pm_timein_cutoff || '14:00',
      p_pm_timeout_start: form.pm_timeout_start || '16:30',
      p_pm_timeout_cutoff: form.pm_timeout_cutoff || '17:30',
    })
    setSaving(false)
    if (e2) {
      setError(e2.message)
      return
    }
    invalidateStudentEvents()
    setForm({ ...BLANK_FORM })
    setShowForm(false)
    setParams({ period: 'All' }, { replace: true })
    setReload(n => n + 1)
  }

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
            <button type="button" className="btn btn-primary" onClick={() => {
              setError(null)
              if (!form.event_date) { setField('event_date', manilaDate()) }
              setShowForm(true)
            }}>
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

      {canCreate && showForm && (
        <Modal id="createEventModal" titleId="createEventTitle" dismiss={() => setShowForm(false)}>
          <div className="modal-content modal-large">
            <div className="modal-head">
              <h2 id="createEventTitle">Create event</h2>
              <button type="button" className="close" aria-label="Close" onClick={() => setShowForm(false)}><X /></button>
            </div>
            <div className="modal-body">
              <form onSubmit={(e) => { void createEvent(e) }}>
                {error && <div className="flash-message flash-danger" role="alert">{error}</div>}
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="eventName">Event Name *</label>
                    <input
                      type="text"
                      id="eventName"
                      placeholder="e.g., General Assembly"
                      value={form.event_name}
                      onChange={(e) => setField('event_name', e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="eventDate">Event Date (PHT) *</label>
                    <input
                      type="date"
                      id="eventDate"
                      value={form.event_date}
                      onChange={(e) => setField('event_date', e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label htmlFor="eventVenue">Venue</label>
                  <input
                    type="text"
                    id="eventVenue"
                    placeholder="e.g., Room 301"
                    value={form.venue}
                    onChange={(e) => setField('venue', e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="eventDescription">Description</label>
                  <textarea
                    id="eventDescription"
                    rows={2}
                    placeholder="Event details..."
                    value={form.description}
                    onChange={(e) => setField('description', e.target.value)}
                  />
                </div>

                <hr className="divider" />
                <h3>Morning session</h3>
                <div className="form-group" style={{ marginBottom: 10 }}>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={form.has_am_session}
                      onChange={(e) => setField('has_am_session', e.target.checked)}
                    />
                    Enable AM Session
                  </label>
                </div>
                {form.has_am_session && (
                  <div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="amTimeInStart">Time-In Start</label>
                        <input id="amTimeInStart" type="time" value={form.am_timein_start} onChange={(e) => setField('am_timein_start', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="amTimeInCutoff">Time-In Cutoff</label>
                        <input id="amTimeInCutoff" type="time" value={form.am_timein_cutoff} onChange={(e) => setField('am_timein_cutoff', e.target.value)} />
                      </div>
                    </div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="amTimeOutStart">Time-Out Start</label>
                        <input id="amTimeOutStart" type="time" value={form.am_timeout_start} onChange={(e) => setField('am_timeout_start', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="amTimeOutCutoff">Time-Out Cutoff</label>
                        <input id="amTimeOutCutoff" type="time" value={form.am_timeout_cutoff} onChange={(e) => setField('am_timeout_cutoff', e.target.value)} />
                      </div>
                    </div>
                  </div>
                )}

                <hr className="divider" />
                <h3>Afternoon session</h3>
                <div className="form-group" style={{ marginBottom: 10 }}>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={form.has_pm_session}
                      onChange={(e) => setField('has_pm_session', e.target.checked)}
                    />
                    Enable PM Session
                  </label>
                </div>
                {form.has_pm_session && (
                  <div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="pmTimeInStart">Time-In Start</label>
                        <input id="pmTimeInStart" type="time" value={form.pm_timein_start} onChange={(e) => setField('pm_timein_start', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="pmTimeInCutoff">Time-In Cutoff</label>
                        <input id="pmTimeInCutoff" type="time" value={form.pm_timein_cutoff} onChange={(e) => setField('pm_timein_cutoff', e.target.value)} />
                      </div>
                    </div>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="pmTimeOutStart">Time-Out Start</label>
                        <input id="pmTimeOutStart" type="time" value={form.pm_timeout_start} onChange={(e) => setField('pm_timeout_start', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label htmlFor="pmTimeOutCutoff">Time-Out Cutoff</label>
                        <input id="pmTimeOutCutoff" type="time" value={form.pm_timeout_cutoff} onChange={(e) => setField('pm_timeout_cutoff', e.target.value)} />
                      </div>
                    </div>
                  </div>
                )}

                <div className="modal-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving ? 'Creating…' : 'Create Event'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
