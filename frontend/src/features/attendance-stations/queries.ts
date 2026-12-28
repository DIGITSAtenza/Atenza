import { supabase } from '../../lib/supabase'
import type { Command, Scope } from './types'

export class StationError extends Error {}

export async function control<T>(scope:Scope, action:Command, fields:object, signal:AbortSignal) {
  const timeout = new AbortController()
  const cancel = () => timeout.abort()
  const timer = setTimeout(cancel,12_000)
  signal.addEventListener('abort',cancel,{once:true})
  try {
    signal.throwIfAborted()
    const {data,error,status} = await supabase.rpc('station_control',{
      p_org:scope.org,p_event:scope.event,p_action:action,p_data:{...fields,actor:scope.actor},
    }).abortSignal(timeout.signal).single<T>()
    signal.throwIfAborted()
    timeout.signal.throwIfAborted()
    if (error && status && status<500) {
      const reason = error.message
      if (/locked/i.test(reason)) { throw new StationError('Operator locked. Ask an administrator to unlock scanning.') }
      if (/Close active/i.test(reason)) { throw new StationError('Close active stations before removing or renaming them.') }
      if (/changed/i.test(reason)) { throw new StationError('Station information changed. Refresh and review the latest details.') }
      if (/pending scans/i.test(reason)) { throw new StationError('Review pending scans before closing.') }
      throw new StationError('Station unavailable. Check your access, event and station name.')
    }
    if (error || !data) { throw new Error('Station response unavailable. Reconnect and retry.') }
    return data
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort',cancel)
  }
}
