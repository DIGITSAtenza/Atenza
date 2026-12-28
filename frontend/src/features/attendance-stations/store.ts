import { heartbeat } from './heartbeat'
import { fresh, offlineAllowed, persist, restore } from './identity'
import { control, StationError } from './queries'
import type { Identity } from './identity'
import type { Scope, Phase, Pulse } from './types'

interface Snapshot {
  station:Identity; names:string[]; phase:Phase; busy:boolean; message:string
}

export function createStationStore(scope:Scope, account:string, names:string[]) {
  const listeners = new Set<() => void>()
  const restored = restore(scope,account,names)
  let state:Snapshot = {
    station:restored,names,phase:restored.closed ? 'Closed' : 'Initializing',busy:false,message:'',
  }
  let scheduler:ReturnType<typeof heartbeat> | undefined
  let channel:BroadcastChannel | undefined
  let session = ''
  let pending:number|null = null
  let staleTimer:ReturnType<typeof setTimeout> | undefined

  function publish(phase:Phase, station=state.station, message='', busy=false, labels=state.names) {
    state = {station,phase,message,busy,names:labels}
    if (station.label) { persist(scope,account,station) }
    for (const listener of listeners) { listener() }
  }

  function offline() {
    const s = state.station
    if (s.closed) { publish('Closed'); return }
    if (s.locked) { publish('Locked'); return }
    if (offlineAllowed(s)) { publish('Offline',s,'Live lock checks are unavailable. Scans will be queued.') }
    else { publish('Error',s,'Reconnect to verify this station before scanning.') }
  }

  async function pulse(signal:AbortSignal) {
    const s = state.station
    if (s.closed || !s.label) { return true }
    const change = s.transition
    const action = change ? change.next ? 'switch' : 'close' : 'pulse'
    if (change) { publish('Initializing',s,'Waiting for station confirmation…',true) }
    try {
      const data = await control<Pulse>(scope,action,{
        id:s.id,session,pending,label:s.label,...change,
      },signal)
      if (signal.aborted) { return false }
      if (typeof data.locked!=='boolean' || !Array.isArray(data.names)) { throw new Error('Invalid station report.') }
      clearTimeout(staleTimer)
      if (action==='close') {
        publish('Closed',{...s,closed:true,verified:false,transition:undefined},'Queued scans remain on this device.',false,data.names)
        channel?.postMessage('changed')
        return true
      }
      const verified:Identity = {
        id:change?.next ?? s.id,label:change?.label ?? s.label,locked:data.locked,closed:false,verified:true,
      }
      publish(data.locked ? 'Locked' : 'Connected',verified,'',false,data.names)
      if (change) { channel?.postMessage('changed') }
      if (!data.locked) {
        staleTimer = setTimeout(() => {
          if (state.phase==='Connected') { publish('Stale',state.station,'Waiting for a fresh station report.') }
        },30_000)
      }
      return true
    } catch (error) {
      if (signal.aborted) { return false }
      if (error instanceof StationError) {
        const locked = /locked/i.test(error.message)
        publish(locked ? 'Locked' : 'Error',{...s,verified:false,locked,transition:undefined},error.message)
      } else {
        publish(s.locked ? 'Locked' : 'Stale',s,'Could not verify station status. Retrying automatically.')
      }
      return false
    }
  }

  function start(canSend:boolean, online:boolean, selectedSession:string) {
    session = selectedSession
    if (!scope.event) { return }
    if (!online) { offline(); return }
    if (state.station.closed) { publish('Closed') }
    else { publish('Initializing') }
    if (!canSend) { return }
    if (!state.station.label) { publish('Error',state.station,'Waiting for event station names.'); return }
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('station:'+scope.org+':'+scope.event)
      channel.onmessage = () => scheduler?.trigger()
    }
    scheduler = heartbeat(pulse)
    return () => {
      scheduler?.stop()
      scheduler = undefined
      channel?.close()
      channel = undefined
      clearTimeout(staleTimer)
    }
  }

  function change(label:string | null, confirmed:boolean) {
    const s = state.station
    if (!navigator.onLine || !scheduler || state.busy || s.locked || s.closed || state.phase!=='Connected') { return }
    if (label!==null && (!state.names.includes(label) || label===s.label)) { return }
    if (pending!==0 && !confirmed) { return }
    scheduler.stop()
    clearTimeout(staleTimer)
    publish('Initializing',{...s,verified:false,transition:{
      label:label ?? s.label,next:label ? crypto.randomUUID() : undefined,confirmed,
    }},'',true)
    scheduler = heartbeat(pulse)
  }

  return {
    start,change,
    get:() => state,
    subscribe:(fn:()=>void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    updatePending:(value:number|null) => { pending=value },
    retry:() => scheduler?.trigger(),
    open() {
      if (!scheduler || !navigator.onLine || state.busy || !state.names.length) { return }
      if (!state.station.closed && state.phase!=='Error') { return }
      publish('Initializing',fresh(state.names.includes(state.station.label) ? state.station.label : state.names[0]))
      scheduler.trigger()
    },
  }
}
