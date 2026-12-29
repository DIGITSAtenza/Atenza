import { supabase } from '../../lib/supabase'
import type { UserProfile } from '../../lib/types'

export interface Receipt {
  user_id: number
  org_id: number
  status: 'created' | 'linked' | 'existing'
}
const messages = {
  limited: 'Too many attempts. Wait 10 minutes before trying again.',
  verify: 'Confirm your email and sign in again.',
  invalid: 'Check your seven-digit ID, name, year, section and gender.',
  blocked:
    'We could not complete registration. Check your ID and ask your organization administrator to verify your email and eligibility.',
}
type Response = Receipt | { status: keyof typeof messages | 'details' }
export async function resolveStudent(id: string, details: Record<string, string | null> | null) {
  const sid = id.trim()
  if (!/^\d{7}$/.test(sid)) {
    throw new Error('Enter exactly seven digits.')
  }
  const { data, error } = await supabase
    .rpc('student_onboarding', { p_student_id: sid, p_details: details })
    .single<Response>()
  if (error || !data) {
    throw new Error('Could not confirm the result. Reconnect and retry using the same ID.')
  }
  if (data.status === 'details') {
    return null
  }
  if ('user_id' in data) {
    return data
  }
  throw new Error(messages[data.status] ?? messages.blocked)
}

export function matches(profile: UserProfile, account: string, receipt: Receipt, id: string) {
  return (
    profile.auth_user_id === account &&
    profile.student_id === id.trim() &&
    profile.is_active === 1 &&
    profile.is_verified === 1 &&
    profile.id === receipt.user_id &&
    profile.org_id === receipt.org_id
  )
}

export function readProgress(key: string) {
  try {
    return sessionStorage.getItem('atenza:onboarding:' + key) ?? ''
  } catch {
    return ''
  }
}
export function progress(key: string, value: string) {
  try {
    if (value) {
      sessionStorage.setItem('atenza:onboarding:' + key, value)
    } else {
      sessionStorage.removeItem('atenza:onboarding:' + key)
    }
  } catch {
    /* Registration still works without session storage. */
  }
}
