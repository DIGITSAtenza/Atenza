import { useState } from 'react'
import Modal from '../../components/Modal'
import type { useScannerStation } from './useScannerStation'

export function ScannerStation({model,disabled}:{model:ReturnType<typeof useScannerStation>;disabled:boolean}) {
  const {state,store,pending,canSend} = model
  const {station,phase,message,names,busy} = state
  const [destination,setDestination] = useState<string|null>()
  const blocked = disabled || busy || !canSend || phase!=='Connected'
  function request(next:string|null) {
    if (pending===0) { store.change(next,false) }
    else { setDestination(next) }
  }
  return <div className="station-control">
    {phase!=='Closed' && <label>Station
      <select value={station.label} disabled={blocked} onChange={e => request(e.target.value)}>
        {!names.includes(station.label) && <option value={station.label}>{station.label || 'Waiting for stations'}</option>}
        {names.map(n => <option key={n}>{n}</option>)}
      </select>
    </label>}
    {phase==='Closed' || phase==='Error' ?
      <button type="button" className="btn" disabled={disabled || !canSend || !names.length} onClick={() => store.open()}>
        {phase==='Closed' ? 'Open station' : 'Register new session'}
      </button> :
      <button type="button" className="btn" disabled={blocked} onClick={() => request(null)}>Close station</button>}
    <span role="status">{phase} · {station.id.slice(0,8)} {phase==='Locked' ? 'Scanning is paused on all your devices for this event.' : message}</span>
    {canSend && ['Stale','Error','Locked'].includes(phase) &&
      <button className="btn" type="button" onClick={store.retry}>Check status</button>}
    {destination!==undefined && <Modal titleId="station-change" dismiss={() => setDestination(undefined)}>
      <div className="modal-content case-list">
        <h2 id="station-change">{destination ? 'Switch to '+destination+'?' : 'Close '+station.label+'?'}</h2>
        <p>{pending===null ? 'The pending scan count is unavailable.' : pending+' scans are pending on this device.'} Keep this device available until synchronization finishes. Queued scans will be preserved.</p>
        <div className="modal-actions">
          <button className="btn" type="button" onClick={() => setDestination(undefined)}>Cancel</button>
          <button className="btn btn-primary" type="button" disabled={blocked} onClick={() => {
            store.change(destination,true)
            setDestination(undefined)
          }}>Confirm</button>
        </div>
      </div>
    </Modal>}
  </div>
}
