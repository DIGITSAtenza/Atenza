import { supabase } from '../../lib/supabase'
import { classify } from './errors'
import type { Action } from './types'

export function reviewClient(org: number, actor: number) {
  return async function request<T>(event: string, action: Action | 'inbox' | 'list' | 'file' | 'status', signal: AbortSignal, data: object = {}) {
    signal.throwIfAborted()
    const result = await supabase.rpc('attendance_cases', {
      p_org: org, p_event: event, p_action: action, p_data: { ...data, actor },
    }).abortSignal(signal).single<T>()
    signal.throwIfAborted()
    if (result.error) {
      if (!result.status || result.status >= 500 && !result.error.code) { throw new Error('Connection interrupted') }
      throw classify(result.error.code, result.error.message)
    }
    if (result.data === null) { throw new Error('Missing response') }
    return result.data
  }
}
