import { supabase } from '../../lib/supabase'
import type { Summary } from './model'
import type { Command } from './commands'

export async function load(org: number) {
  const { data, error } = await supabase
    .rpc('finance_assessments', { p_org: org, p_action: 'summary', p_data: {} })
    .returns<Summary>()
  if (error || !data || typeof data !== 'object' || !('periods' in data) ||
    ![data.periods, data.campaigns, data.mine, data.events].every(Array.isArray)) {
    throw new Error('Unable to load finance. Check your connection and organization access, then refresh.')
  }
  return data
}

export async function save(org: number, command: Command): Promise<number | string> {
  const { data, error } = await supabase.rpc('finance_assessments', {
    p_org: org, p_action: command.action, p_data: command.payload,
  }).returns<{ issued: number }>()
  if (error?.code === '23505') { return 'This collection already exists. Refresh to see it.' }
  if (error?.code === 'P0001') { return error.message }
  if (error || !data || !('issued' in data) || !Number.isSafeInteger(data.issued) || data.issued < 0) {
    throw Error('Unconfirmed assessment change')
  }
  return data.issued
}
