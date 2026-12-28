import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { manilaTimestamp } from '../lib/attendanceDate'
import { SESSION_LABELS } from '../lib/types'

type Station = { id: string; label: string; operator: string; session: string; state: string; seen: string; locked: boolean; pending: number | null }
type Scope = { org: number; event: string }
function control({ org, event }: Scope, action: string, data: object) {
  return supabase.rpc('station_control', { p_org: org, p_event: event, p_action: action, p_data: data })
}

export function StationMonitor({ org, event, names, manage }: Scope & { names: string[]; manage: boolean }) {
  const [stations, setStations] = useState<Station[]>([])
  const [message, setMessage] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [stale, setStale] = useState(false)
  useEffect(() => {
    let active = true
    const load = async () => {
      const { data, error } = await control({ org, event }, 'list', {}).returns<Station[]>()
      if (!active) { return }
      setStale(!!error)
      if (Array.isArray(data)) { setStations(data) }
    }
    void load()
    const timer = window.setInterval(() => { if (!document.hidden) { void load() } },15000)
    return () => { active = false; window.clearInterval(timer) }
  }, [org, event, refresh])
  async function change(action: string, data: object) {
    const { error } = await control({ org, event }, action, data)
    setMessage(error ? 'Couldn’t save. Check your access and connection, then try again.' : 'Saved.')
    setRefresh(n => n+1)
  }
  return <details className="home-paper">
    <summary>Attendance stations · {stations.length}</summary>
    {manage && <p>Locking pauses this operator’s scans for this event on all devices. Saved scans can sync after unlock.</p>}
    {stale && <p role="alert">Refresh failed. Showing last known station reports.</p>}
    {stations.map(s => <article key={s.id} className="home-event">
      <h3>{s.label} · {s.operator}</h3>
      <p>{s.locked ? 'Locked · ' : ''}{s.state} · {SESSION_LABELS[s.session]} · {s.pending ?? '—'} pending on device</p>
      <small>Last report: {manilaTimestamp(s.seen)}</small>
      {manage && s.state !== 'Closed' && <button type="button" className="btn" onClick={() => {
        const note = window.prompt('Reason for changing this station’s lock (at least 3 characters)')?.trim()
        if (note) { void change(s.locked ? 'unlock' : 'lock', { id: s.id, note }) }
      }}>{s.locked ? 'Unlock' : 'Lock station'}</button>}
    </article>)}
    {manage && <form onSubmit={e => {
      e.preventDefault()
      const text = String(new FormData(e.currentTarget).get('names'))
      void change('configure',{ names: text.split('\n').map(n => n.trim()).filter(Boolean) })
    }}>
      <label>Station names, one per line<textarea name="names" defaultValue={names.join('\n')} required /></label>
      <button type="submit" className="btn">Save stations</button>
    </form>}
    <button type="button" className="btn" onClick={() => {
      const note = window.prompt('Describe the lost or damaged device, circumstances and estimated missing scans.')?.trim()
      if (note) { void change('incident',{ note }) }
    }}>Report device incident</button>
    <p role="status">{message}</p>
  </details>
}

export function ScannerStation({ org, event, operator, names, session, pending, onLock, disabled }: Scope & {
  operator: number; names: string[]; session: string; pending: number | null; onLock: (value:boolean) => void; disabled:boolean
}) {
  const key = `atenza:station:${org}:${event}:${operator}`
  const [label, setLabel] = useState(() => {
    try { return sessionStorage.getItem(`${key}:name`) || names[0] } catch { return names[0] }
  })
  const [id, setId] = useState<string>(() => {
    try { return sessionStorage.getItem(key) || crypto.randomUUID() } catch { return crypto.randomUUID() }
  })
  const [message, setMessage] = useState('')
  const count = useRef(pending)
  useEffect(() => { count.current = pending }, [pending])
  useEffect(() => {
    if (!id) { return }
    try { sessionStorage.setItem(key,id); sessionStorage.setItem(`${key}:name`,label) } catch { /* In memory only. */ }
    let active = true
    const pulse = async () => {
      if (!navigator.onLine) { return }
      const { data, error } = await control({ org, event }, 'pulse', { id, label, session, pending: count.current }).returns<{locked:boolean}>()
      if (!active) { return }
      if (error || !data || !('locked' in data)) { setMessage('Station status unavailable. Check your connection.'); return }
      onLock(data.locked)
      setMessage(data.locked ? 'Station locked by administrator.' : '')
    }
    const onOnline = () => { void pulse() }
    void pulse()
    const timer = window.setInterval(onOnline, 15000)
    window.addEventListener('online', onOnline)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('online', onOnline) }
  }, [org,event,id,label,session,onLock,key])
  async function close(next?: string) {
    const { error } = await control({ org, event }, 'close', { id, pending })
    if (error) { setMessage('Reconnect to close this station.'); return }
    if (next) { setLabel(next); setId(crypto.randomUUID()) }
    else {
      try { sessionStorage.removeItem(key); sessionStorage.removeItem(`${key}:name`) } catch { /* In memory only. */ }
      setId(''); setMessage(`Station closed · ${pending ?? 'Unknown'} pending on device`); onLock(true)
    }
  }
  return <div className="station-control">
    {id ? <><label>Station<select value={label} disabled={disabled} onChange={e => void close(e.target.value)}>
      {names.map(n => <option key={n}>{n}</option>)}
    </select></label>
    <button type="button" className="btn" disabled={disabled} onClick={() => { void close() }}>Close station</button></> :
      <button type="button" className="btn" onClick={() => setId(crypto.randomUUID())}>Open station</button>}
    <span role="status">{message}</span>
  </div>
}
