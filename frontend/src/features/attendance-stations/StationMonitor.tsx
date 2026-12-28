import { useState } from 'react'
import Modal from '../../components/Modal'
import { manilaTimestamp } from '../../lib/attendanceDate'
import { SESSION_LABELS } from '../../lib/types'
import { useStationMonitor } from './useStationMonitor'
import { incidentTypes } from './types'
import type { Scope, Station, Incident } from './types'
import { overview, priority, stationNames } from './model'

type Dialog = {action:'configure'; names:string[]; expected:string[]} |
  {action:'lock'|'unlock'; station:Station; affected:Station[]} |
  {action:'incident'} | {action:'resolve'; incident:Incident}

function pendingText(stations:Station[]) {
  const {pending,unknown} = overview(stations)
  return pending+' reported pending'+(unknown ? ' · '+unknown+' unknown' : '')
}

function IncidentFields({stations}:{stations:Station[]}) {
  return <>
    <label>Incident type<select name="kind" required defaultValue="">
      <option value="" disabled>Choose a type</option>
      {incidentTypes.map(type => <option key={type}>{type}</option>)}
    </select></label>
    <label>Affected station<select name="station">
      <option value="">Unknown or not applicable</option>
      {stations.map(s => <option key={s.id} value={s.id}>{s.label} · {s.operator} · {s.id.slice(0,8)}</option>)}
    </select></label>
    <label>Estimated missing scans (optional)<input type="number" min={0} max={2_147_483_647} name="missing" /></label>
    <label>Immediate action taken (optional)<textarea name="immediate" maxLength={500} /></label>
  </>
}

export function StationMonitor({manage,...scope}:Scope & {manage:boolean}) {
  const monitor = useStationMonitor(scope)
  const {data,stale,busy,message,error,change,refresh} = monitor
  const [dialog,setDialog] = useState<Dialog>()
  const [validation,setValidation] = useState('')
  const [draft,setDraft] = useState<string>()
  const stations = [...(data?.stations ?? [])].sort((a,b) => priority(a)-priority(b))
  const counts = overview(stations)
  const admin = manage && data?.manager
  function open(next:Dialog) {
    setValidation('')
    monitor.reset()
    setDialog(next)
  }
  function configure() {
    if (!data) { return }
    try {
      const names = stationNames(draft ?? data.names.join('\n'))
      if (stations.some(s=>s.state!=='Closed' && !names.includes(s.label))) {
        throw new Error('Close active stations before removing or renaming them.')
      }
      open({action:'configure',names,expected:data.names})
    } catch (error_) { setValidation(error_ instanceof Error ? error_.message : 'Check station names.') }
  }
  async function submit(form:HTMLFormElement) {
    if (!dialog || busy) { return }
    const values = new FormData(form)
    const text = (name:string) => String(values.get(name) ?? '').trim()
    const note = text('note')
    if (dialog.action!=='configure' && note.length<3) { setValidation('Enter at least three characters.'); return }
    setValidation('')
    let fields:object
    switch (dialog.action) {
      case 'configure': fields={names:dialog.names,expected:dialog.expected}; break
      case 'incident': fields={note,id:text('station') || null,kind:text('kind'),missing:text('missing') || null,immediate:text('immediate')}; break
      case 'resolve': fields={note,incident:dialog.incident.id}; break
      default: fields={note,id:dialog.station.id}
    }
    if (await change(dialog.action,fields)) {
      if (dialog.action==='configure') { setDraft(undefined) }
      setDialog(undefined)
    }
  }
  return <details className="home-paper case-list">
    <summary>Attendance stations · {stations.length}{!!data?.incidents.length && ' · '+data.incidents.length+' unresolved incidents'}</summary>
    {stale && <p role="alert">{data ? 'Showing the last station reports. Live status unavailable.' : 'Could not load stations. Check your connection.'}</p>}
    {!data && !stale && <p role="status">Loading stations…</p>}
    <button className="btn" type="button" onClick={refresh}>Refresh stations</button>
    {data && <>
      <p>{counts.connected} connected · {counts.stale} delayed or unreachable · {counts.locked} locked operators · {counts.closed} closed</p>
      <small>{pendingText(stations)} · Last refresh {manilaTimestamp(data.at)}</small>
      {admin && data.incidents.map(i => <article className="home-event" key={i.id}>
        <h3>{i.kind} · {i.station_id?.slice(0,8) ?? 'Station unknown'}</h3>
        <small>Reported by #{i.reporter} · {manilaTimestamp(i.created)}</small>
        <p>{i.description}</p><p>Estimated missing scans: {i.missing ?? 'Unknown'}</p>
        {i.immediate && <p>Action taken: {i.immediate}</p>}
        <button className="btn" type="button" disabled={busy || stale} onClick={()=>open({action:'resolve',incident:i})}>Resolve incident</button>
      </article>)}
      {!stations.length && <p>No stations have reported yet.</p>}
      {stations.map(s => <article key={s.id} className="home-event">
        <h3>{s.label} · {s.operator} · {s.id.slice(0,8)}</h3>
        <p>{s.locked && <strong>Locked · </strong>}{s.state} · {SESSION_LABELS[s.session]} · {s.pending ?? 'Unknown'} pending on device</p>
        <small>Last report: {manilaTimestamp(s.seen)}</small>
        {admin && s.state!=='Closed' && <button className="btn" type="button" disabled={busy || stale}
          onClick={()=>open({action:s.locked?'unlock':'lock',station:s,affected:stations.filter(t=>t.operatorId===s.operatorId && t.state!=='Closed')})}>
          {s.locked?'Unlock operator':'Lock operator'}
        </button>}
      </article>)}
      {admin && <>
        <label>Station names, one per line<textarea value={draft ?? data.names.join('\n')} onChange={e=>setDraft(e.target.value)} /></label>
        <button type="button" className="btn" disabled={busy || stale} onClick={configure}>Review station names</button>
        <details><summary>Station activity ({data.history.length})</summary>
          {data.history.map((h,index) => <article key={index} className="home-event">
            <strong>{h.action.replace('station_','')} · {h.actor}</strong>
            <p>{manilaTimestamp(h.at)} · {h.details.station?.slice(0,8)} {h.details.next && '→ '+h.details.next.slice(0,8)} {h.details.label} {h.details.names?.join(', ')}</p>
            {h.details.incident && <small>Incident {h.details.incident.slice(0,8)}</small>}
            {h.details.reason && <p>{h.details.reason}</p>}
          </article>)}
        </details>
      </>}
      <button type="button" className="btn" disabled={busy} onClick={()=>open({action:'incident'})}>Report device incident</button>
    </>}
    {!dialog && validation && <p role="alert">{validation}</p>}
    {message && <p role="status">{message}</p>}
    {dialog && <Modal titleId="station-dialog" dismiss={()=>{if (!busy) { setDialog(undefined) }}}>
      <form className="modal-content case-list" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}>
        <h2 id="station-dialog">{{configure:'Confirm station names',incident:'Report device incident',resolve:'Resolve incident',lock:'Lock operator',unlock:'Unlock operator'}[dialog.action]}</h2>
        <strong>{data?.event}</strong>
        {'station' in dialog && <>
          <p>{dialog.station.operator} · {dialog.station.label} · {dialog.station.locked?'Locked → Unlocked':'Unlocked → Locked'}</p>
          <p>This affects all devices for this operator at this event. {dialog.affected.length} active sessions · {pendingText(dialog.affected)}. Queued scans remain saved.</p>
        </>}
        {dialog.action==='configure' && <p>{dialog.names.join(' · ')}</p>}
        {dialog.action==='resolve' && <p>{dialog.incident.kind} · {dialog.incident.description}</p>}
        {dialog.action==='incident' && <IncidentFields stations={stations} />}
        {dialog.action!=='configure' && <label>{dialog.action==='incident'?'Description':dialog.action==='resolve'?'Resolution':'Reason'}
          <textarea required minLength={3} maxLength={'station' in dialog ? 500 : 1000} name="note" /></label>}
        {(validation || error || stale) && <p role="alert">{validation || error || 'Reconnect and refresh before saving.'}</p>}
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={()=>{setDialog(undefined);setValidation('')}}>Cancel</button>
          <button className="btn btn-primary" type="submit" disabled={busy || stale}>{busy?'Saving…':'Confirm'}</button>
        </div>
      </form>
    </Modal>}
  </details>
}
