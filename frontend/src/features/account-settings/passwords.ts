import { supabase } from '../../lib/supabase'
import { passwordError } from './validation'

export function authMessage(error: { code?: string; status?: number }, verifying = false) {
  if (error.status === 429) { return 'Too many attempts. Wait a few minutes and retry.' }
  if (!error.status || error.status >= 500) { return 'Cannot confirm the request. Check your connection and try signing in before retrying.' }
  if (verifying && error.code === 'invalid_credentials') { return 'Current password is incorrect.' }
  if (error.code === 'weak_password') { return 'Choose a stronger password.' }
  if (error.code === 'same_password') { return 'Choose a different password.' }
  if (error.code === 'otp_expired' || error.status === 401 || error.code === 'session_not_found') {
    return 'Session expired. Sign in again or request a new reset link.'
  }
  return 'Unable to complete this request. Sign in again or request a new reset link.'
}

export async function changePassword(id: string, password: string, confirm: string,
  credentials?: { email: string; current: string }) {
  const issue = passwordError(password, confirm)
  if (issue) { throw Error(issue) }
  if (credentials) {
    if (!credentials.current) { throw Error('Enter your current password.') }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: credentials.email, password: credentials.current,
    })
    if (error) { throw Error(authMessage(error, true)) }
    if (data.user.id !== id) { throw Error('Account changed. Sign in again.') }
  }
  const { data: { session } } = await supabase.auth.getSession()
  if (!session || session.user.id !== id) { throw Error('Session expired. Request a new reset link or sign in again.') }
  const result = await supabase.auth.updateUser(credentials
    ? { password, current_password: credentials.current } : { password })
  if (result.error) { throw Error(authMessage(result.error)) }
}

export async function requestReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin + '/reset-password',
  })
  if (error) { throw Error(authMessage(error)) }
  return 'If an account matches this email, a reset link will arrive in your inbox.'
}
