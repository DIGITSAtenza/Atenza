import { isUpcomingEvent } from '../features/events/lifecycle'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BadgeCheck, Download, Maximize2, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import Modal from '../components/Modal'
import { manilaDate } from '../lib/attendanceDate'
import { eventForQr, studentEvents } from '../lib/studentEvents';
import type { StudentEvent } from '../lib/studentEvents';
import { buildQrPayload, generateQrDataUrl } from '../lib/qr'
import { fullName } from '../lib/types';
import type { UserProfile } from '../lib/types';

export default function MyQrPage() {
  const { profile } = useAuth()
  if (!profile) {return <p role="status">Loading your ID…</p>}
  return <StudentId key={`${profile.org_id}:${profile.id}`} profile={profile} />
}

function StudentId({ profile }: { profile: UserProfile }) {
  const [params, setParams] = useSearchParams()
  const [events, setEvents] = useState<StudentEvent[] | null>()
  const [attempt, setAttempt] = useState(0)
  const today = manilaDate()
  useEffect(() => {
    let active = true
    setEvents(undefined)
    void studentEvents(profile).then(({ data, error }) => {
      if (!active) {return}
      setEvents(error ? null : data.filter(eligible).sort((a, b) => a.event_date.localeCompare(b.event_date)))
    })
    return () => { active = false }
  }, [profile, attempt])
  const current = events?.filter(e => e.event_date === today)
  const active = current?.filter(e => e.status === 'active')
  const suggested = active?.length === 1 ? active[0] : current?.length === 1 ? current[0] : null
  const eventId = params.get('event_id') ?? suggested?.event_id ?? ''
  return <div className="campus-task campus-id">
    <div className="task-heading"><h1>My ID</h1><Link to="/events">Events</Link></div>
    <section className="task-paper">
      <div className="id-person">
        <span className="campus-avatar">{profile.photo ? <img src={profile.photo} alt="" /> : `${profile.first_name[0] ?? ''}${profile.last_name[0] ?? ''}`}</span>
        <div><h2>{fullName(profile)}</h2><p>{profile.student_id} · {profile.section}</p>
          {profile.is_verified === 1 && <span className="id-verified"><BadgeCheck /> Verified member</span>}
        </div>
      </div>
      <label htmlFor="eventSelect">Attendance event</label>
      <select id="eventSelect" value={eventId} disabled={!events?.length}
        onChange={e => setParams({ event_id: e.target.value }, { replace: true })}>
        <option value="">{events === undefined ? 'Loading events…' : 'Choose an event'}</option>
        {eventId && !events?.some(e => e.event_id === eventId) && <option value={eventId}>{eventId}</option>}
        {events?.map(e => <option key={e.event_id} value={e.event_id}>{e.event_date === today ? 'Today' : e.event_date} · {e.event_name}</option>)}
      </select>
      {events === null && <p role="alert">Couldn’t load events. <button type="button" className="btn" onClick={() => setAttempt(n => n + 1)}>Retry</button></p>}
      {eventId ? <EventCode key={`${eventId}:${attempt}`} profile={profile} eventId={eventId} /> :
        <p className="muted" role="status">{events?.length === 0 ? 'No current or upcoming events.' : 'Choose an event to show your attendance QR code.'}</p>}
    </section>
  </div>
}

function eligible(event: StudentEvent) {
  return isUpcomingEvent(event, manilaDate())
}

function downloadId(src: string, event: StudentEvent) {
  const image = new Image()
  image.onload = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 704
    canvas.height = 820
    const ctx = canvas.getContext('2d')
    if (!ctx) { return }
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 704, 820)
    ctx.fillStyle = '#800020'
    ctx.font = 'bold 32px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Atenza', 352, 48)
    ctx.drawImage(image, 32, 72, 640, 640)
    ctx.fillText(event.event_name, 352, 758, 640)
    ctx.font = '24px sans-serif'
    ctx.fillText(event.event_date, 352, 795)
    const link = document.createElement('a')
    link.download = `Atenza-${event.event_id}.png`
    link.href = canvas.toDataURL()
    link.click()
  }
  image.src = src
}

function EventCode({ profile, eventId }: { profile: UserProfile; eventId: string }) {
  const [code, setCode] = useState<{ event: StudentEvent; src: string } | null>()
  const [large, setLarge] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setCode(undefined)
    void eventForQr(profile, eventId).then(async ({ data, error }) => {
      if (!active) {return}
      if (error || !data || !eligible(data)) {return setCode(null)}
      const src = await generateQrDataUrl(JSON.stringify(buildQrPayload(profile, data)))
      if (active) {setCode({ event: data, src })}
    }).catch(() => { if (active) {setCode(null)} })
    return () => { active = false }
  }, [profile, eventId, retry])
  if (code === undefined) {return <p role="status">Preparing your QR code…</p>}
  if (!code) {return <p role="alert">Couldn’t prepare this code. Check your connection or select another event. <button type="button" className="btn" onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
  const { event, src } = code
  return <div className="id-code">
    <button type="button" aria-label="Enlarge QR code" onClick={() => setLarge(true)}>
      <img id="qrImage" src={src} alt="Attendance QR code" /><span><Maximize2 /> Enlarge</span>
    </button>
    <h3>{event.event_name}</h3>
    <p>{event.event_date} · {event.venue || 'Venue to be confirmed'}</p>
    <button type="button" className="btn btn-primary" onClick={() => downloadId(src,event)}><Download /> Save QR for offline use</button>
    <small>Keep this code private. It contains your name, student number and section. Show it only to the attendance officer.</small>
    {large && <Modal titleId="id-event" dismiss={() => setLarge(false)}>
      <div className="modal-content id-expanded">
        <div className="task-heading"><h2 id="id-event">{event.event_name}</h2><button type="button" className="campus-round" aria-label="Close enlarged QR" onClick={() => setLarge(false)}><X /></button></div>
        <img src={src} alt="Enlarged attendance QR code" />
        <strong>{fullName(profile)} · {profile.section}</strong>
      </div>
    </Modal>}
  </div>
}
