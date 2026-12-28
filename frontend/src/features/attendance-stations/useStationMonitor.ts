import { useLayoutEffect, useRef, useState } from 'react'
import { heartbeat } from './heartbeat'
import { control } from './queries'
import type { Command, Dashboard, Scope } from './types'

export function useStationMonitor({org,event,actor}:Scope) {
  const [data,setData] = useState<Dashboard>()
  const [stale,setStale] = useState(!navigator.onLine)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const revision = useRef(0)
  const scheduler = useRef<ReturnType<typeof heartbeat> | null>(null)
  const channel = useRef<BroadcastChannel | null>(null)
  useLayoutEffect(() => {
    const timer = heartbeat(async signal => {
      const generation = revision.current
      try {
        const result = await control<Dashboard>({org,event,actor},'dashboard',{},signal)
        if (signal.aborted || generation!==revision.current) { return false }
        if (!Array.isArray(result.stations)) { throw new Error('Invalid dashboard') }
        setData(result)
        setStale(false)
        return true
      } catch {
        if (!signal.aborted) { setStale(true) }
        return false
      }
    })
    scheduler.current = timer
    if (typeof BroadcastChannel !== 'undefined') {
      const bus = new BroadcastChannel('station:'+org+':'+event)
      bus.onmessage = timer.trigger
      channel.current = bus
    }
    const offline = () => setStale(true)
    window.addEventListener('offline',offline)
    return () => {
      window.removeEventListener('offline',offline)
      channel.current?.close()
      channel.current = null
      timer.stop()
      active.current?.abort()
      active.current = null
    }
  },[org,event,actor])
  async function change(action:Command, fields:object) {
    if (active.current || !navigator.onLine) { return false }
    const request = new AbortController()
    active.current = request
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await control({org,event,actor},action,fields,request.signal)
      if (request.signal.aborted) { return false }
      channel.current?.postMessage('changed')
      setMessage('Station update saved.')
      return true
    } catch (error_) {
      if (!request.signal.aborted) { setError(error_ instanceof Error ? error_.message : 'Refresh and check the station.') }
      return false
    } finally {
      if (!request.signal.aborted) {
        active.current = null
        revision.current++
        scheduler.current?.trigger()
        setBusy(false)
      }
    }
  }
  return {data,stale,busy,message,error,change,refresh:()=>scheduler.current?.trigger(),reset:()=>setError('')}
}
