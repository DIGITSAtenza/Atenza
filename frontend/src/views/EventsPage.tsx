import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Archive, ChevronRight, MapPin, Plus, QrCode } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Attendance } from '../features/dashboard/Attendance'
import CreateEventDialog from '../features/events/CreateEventDialog'
import { isUpcomingEvent } from '../features/events/lifecycle'
import { loadManagementEvents } from '../features/events/management'
import type { ManagementEvent } from '../features/events/management'
import { manilaDate } from '../lib/attendanceDate'
import { FINANCE_ENABLED } from '../lib/features'
import { studentEvents } from '../lib/studentEvents'
import { canCreateEvents, canUseOfficerTools } from '../lib/types'
import './campus-home.css'
import './campus-events.css'

const STATUS_TABS = ['all', 'upcoming', 'active', 'completed', 'cancelled'] as const
const periods = ['Today', 'Upcoming', 'Past', 'All'] as const
const month = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'Asia/Manila' })

function wantsCreateEvent(state: unknown): boolean {
  return Boolean(state && typeof state === 'object' && 'createEvent' in state && state.createEvent)
}

interface EventsLoadRecord {
  orgId: number
  managementView: boolean
  reload: number
  events: ManagementEvent[] | null
  totalCount: number | null
  failed: boolean
}

export default function EventsPage() {
  const { profile, roles } = useAuth()
  const canCreate = canCreateEvents(profile, roles)
  const officer = canUseOfficerTools(profile, roles)
  const [params, setParams] = useSearchParams()
  const [reload, setReload] = useState(0)
  const [loaded, setLoaded] = useState<EventsLoadRecord | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const createFromState = canCreate && wantsCreateEvent(location.state)
  const [showForm, setShowForm] = useState(() => createFromState)

  useEffect(() => {
    if (!createFromState) { return }
    void navigate('/events', { replace: true, state: null })
  }, [createFromState, navigate])

  const orgId = profile?.org_id
  const managementView = officer || canCreate
  useEffect(() => {
    if (!profile || !orgId) { return }
    let active = true
    const request = managementView
      ? loadManagementEvents(orgId).then((res) => ({
          data: res.data,
          count: res.data?.length ?? null,
          error: res.error,
        }))
      : studentEvents(profile, { fresh: reload > 0 })
    void request.then(({ data, count, error }) => {
      if (!active) { return }
      setLoaded({
        orgId,
        managementView,
        reload,
        events: error ? null : (data ?? []),
        totalCount: error ? null : (typeof count === 'number' ? count : (data?.length ?? null)),
        failed: Boolean(error),
      })
    }).catch(() => {
      if (!active) { return }
      setLoaded({
        orgId,
        managementView,
        reload,
        events: null,
        totalCount: null,
        failed: true,
      })
    })
    return () => { active = false }
  }, [profile, orgId, managementView, reload])

  const isCurrent = Boolean(
    orgId &&
    loaded &&
    loaded.orgId === orgId &&
    loaded.managementView === managementView &&
    loaded.reload === reload,
  )
  const failed = isCurrent && Boolean(loaded?.failed)
  const events = isCurrent && !failed ? (loaded?.events ?? null) : null
  const totalEvents = isCurrent && !failed ? (loaded?.totalCount ?? events?.length ?? null) : null
  const dialogOpen = showForm || createFromState

  const today = manilaDate()
  const period = periods.find((p) => p === params.get('period')) ??
    (events?.some((e) => e.event_date === today) ? 'Today' : 'Upcoming')
  const status = STATUS_TABS.find((s) => s === params.get('status')) ?? 'all'
  const filtered = (events ?? []).filter((e) => {
    if (status !== 'all' && (e.status ?? 'upcoming') !== status) { return false }
    if (period === 'Today') { return e.event_date === today }
    if (period === 'Upcoming') { return e.event_date > today && isUpcomingEvent(e, today) }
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
            <Plus aria-hidden="true" /> Create event
          </button>
        )}
      </div>
      <div role="group" className="home-filters" aria-label="Event dates">
        {periods.map((p) => (
          <button
            type="button"
            key={p}
            aria-pressed={period === p}
            onClick={() => setParams({ period: p, status }, { replace: true })}
          >
            {p}
          </button>
        ))}
      </div>
      <section className="home-paper" aria-label="Event list">
        <div className="home-row">
          <h2>{period === 'Today' ? 'Today’s events' : `${period} events`}</h2>
          <select
            aria-label="Event status"
            value={status}
            onChange={(e) => setParams({ period, status: e.target.value }, { replace: true })}
          >
            {STATUS_TABS.map((s) => (
              <option key={s} value={s}>
                {s === 'all' ? 'All statuses' : s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </div>
        {failed ? (
          <p role="alert">
            Couldn’t load events.{' '}
            <button type="button" className="btn" onClick={() => setReload((n) => n + 1)}>
              Retry
            </button>
          </p>
        ) : !events ? (
          <p role="status">Loading events…</p>
        ) : filtered.length === 0 ? (
          <p role="status">
            {events.length ? (
              <>
                No matches.{' '}
                <button type="button" className="btn" onClick={() => setParams({ period: 'All' }, { replace: true })}>
                  Show all events
                </button>
              </>
            ) : (
              'No events have been posted yet.'
            )}
          </p>
        ) : (
          filtered.map((e) => (
            <article className="calendar-entry" key={e.id}>
              <Link className="calendar-link" to={`/events/${encodeURIComponent(e.event_id)}${location.search}`}>
                <time className="campus-date" dateTime={e.event_date}>
                  <small>{month.format(new Date(`${e.event_date}T00:00:00+08:00`))}</small>
                  <b>{e.event_date.slice(-2)}</b>
                </time>
                <span>
                  <b>{e.event_name}</b>
                  <small><MapPin aria-hidden="true" /> {e.venue || 'Venue to be confirmed'}</small>
                  <small>{e.event_date.slice(0, 4)} · {e.event_id}</small>
                  <small>
                    {[e.has_am_session && `AM ${e.am_timein_start || 'TBA'}`, e.has_pm_session && `PM ${e.pm_timein_start || 'TBA'}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
              <div className="home-row">
                <span className={`status-badge status-${e.status ?? 'upcoming'}`}>{e.status ?? 'upcoming'}</span>
                {isUpcomingEvent(e, today) && (
                  <Link
                    className="btn"
                    aria-label={`My ID for ${e.event_name}`}
                    to={`/my-qr?event_id=${encodeURIComponent(e.event_id)}`}
                  >
                    <QrCode aria-hidden="true" />My ID
                  </Link>
                )}
              </div>
            </article>
          ))
        )}
      </section>
      {profile && <Attendance profile={profile} total={totalEvents} />}
      {officer && (
        <nav className="home-row" aria-label="Event tools">
          <Link to="/officer">Management center</Link>
          <Link to="/archive"><Archive aria-hidden="true" /> Archive</Link>
          {canCreate && FINANCE_ENABLED && <Link to="/finance">Event contributions</Link>}
        </nav>
      )}

      {canCreate && profile && (
        <CreateEventDialog
          owner={profile}
          open={dialogOpen}
          onDismiss={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false)
            setParams({ period: 'All' }, { replace: true })
            setReload((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}
