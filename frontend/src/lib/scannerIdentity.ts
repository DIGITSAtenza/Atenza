import { clearStations } from '../features/attendance-stations/identity'
import type { UserProfile } from './types'

export type ScannerIdentity = { id: number; org_id: number; auth_user_id: string }

const key = `atenza:scanner:${import.meta.env.VITE_SUPABASE_URL}`

// This is only an address for the local queue, never a profile or a role grant.
export function cacheScanner(identity: ScannerIdentity | null) {
  if (!identity) { clearStations() }
  else {
    const prior = cachedScanner(identity.auth_user_id)
    if (prior && (prior.id !== identity.id || prior.org_id !== identity.org_id)) { clearStations() }
  }
  try {
    if (!identity) {localStorage.removeItem(key)}
    else {
      const { id, org_id, auth_user_id } = identity
      localStorage.setItem(key, JSON.stringify({ id, org_id, auth_user_id }))
    }
  } catch { /* Storage may be disabled. Keep the live session usable. */ }
}

export function cachedScanner(uid: string): ScannerIdentity | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      !value || typeof value !== 'object' ||
      !('auth_user_id' in value) || value.auth_user_id !== uid ||
      !('id' in value) || typeof value.id !== 'number' || !Number.isSafeInteger(value.id) || value.id < 1 ||
      !('org_id' in value) || typeof value.org_id !== 'number' || !Number.isSafeInteger(value.org_id) || value.org_id < 1
    ) { return null }
    return { id: value.id, org_id: value.org_id, auth_user_id: uid }
  } catch { return null }
}

export function scannerFor(uid: string, profile: UserProfile, roles: string[]): ScannerIdentity | null {
  if (profile.auth_user_id !== uid || profile.is_active !== 1 || profile.is_verified !== 1 ||
    (!roles.length && profile.is_admin !== 1)) {return null}
  return { id: profile.id, org_id: profile.org_id, auth_user_id: uid }
}
