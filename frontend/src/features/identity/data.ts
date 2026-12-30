import { discover } from '../organization-workspace/operations'
import { activeWorkspace } from '../organization-workspace/model'
import { supabase } from '../../lib/supabase'
import type { UserProfile } from '../../lib/types'
import type { IdentityHydrationServices, IdentityQuery } from './hydration'
import { cachedScanner, cacheScanner, scannerFor } from '../../lib/scannerIdentity'

const nullableString = (field: unknown) => field === null || typeof field === 'string'

function isUserProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== 'object') { return false }
  return 'id' in value && Number.isSafeInteger(value.id) && 'student_id' in value && typeof value.student_id === 'string' &&
    'last_name' in value && typeof value.last_name === 'string' && 'first_name' in value && typeof value.first_name === 'string' &&
    'middle_initial' in value && nullableString(value.middle_initial) && 'section' in value && typeof value.section === 'string' &&
    'year_level' in value && typeof value.year_level === 'string' && 'gender' in value && typeof value.gender === 'string' &&
    'date_of_birth' in value && nullableString(value.date_of_birth) && 'email' in value && nullableString(value.email) &&
    'contact' in value && nullableString(value.contact) && 'photo' in value && nullableString(value.photo) &&
    'password_hash' in value && nullableString(value.password_hash) && 'is_verified' in value && Number.isSafeInteger(value.is_verified) &&
    'is_active' in value && Number.isSafeInteger(value.is_active) && 'is_admin' in value && Number.isSafeInteger(value.is_admin) &&
    'is_super_admin' in value && (typeof value.is_super_admin === 'boolean' || Number.isSafeInteger(value.is_super_admin)) &&
    'email_verification_token' in value && nullableString(value.email_verification_token) &&
    'email_verified_at' in value && nullableString(value.email_verified_at) && 'auth_user_id' in value && nullableString(value.auth_user_id) &&
    'org_id' in value && Number.isSafeInteger(value.org_id) && 'created_at' in value && nullableString(value.created_at) &&
    'updated_at' in value && nullableString(value.updated_at)
}

async function loadProfile(authUserId: string): Promise<IdentityQuery<UserProfile>> {
  const result = await supabase.from('users').select('*').eq('auth_user_id', authUserId).maybeSingle()
  const data: unknown = result.data
  const valid = isUserProfile(data)
  const failed = !!result.error || data !== null && data !== undefined && !valid
  if (failed || !valid) { return { data: null, failed, status: result.status } }
  const { rows, status } = await discover(data.org_id)
  if (!rows) { return { data: null, failed: true, status } }
  const current = activeWorkspace(rows)
  return { data: { ...data, workspaces: rows, is_admin: current?.is_admin ? 1 : 0 }, failed: false, status }
}

async function loadRoles(profile: UserProfile): Promise<IdentityQuery<string[]>> {
  if (!activeWorkspace(profile.workspaces ?? [])) { return { data: [], failed: false, status: 200 } }
  const { data, error, status } = await supabase.from('officer_roles').select('role')
    .eq('user_id', profile.id).eq('org_id', profile.org_id).eq('is_active', 1).returns<{ role: string }[]>()
  return { data: error ? null : data.map((row) => row.role), failed: !!error, status }
}

export const identityHydrationServices: IdentityHydrationServices = {
  loadProfile,
  loadRoles,
  getCachedScanner: cachedScanner,
  cacheScanner,
  scannerFor,
  isOnline: () => navigator.onLine,
}
