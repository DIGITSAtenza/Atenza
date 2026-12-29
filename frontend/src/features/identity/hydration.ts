import type { ScannerIdentity } from '../../lib/scannerIdentity'
import type { UserProfile } from '../../lib/types'

export type IdentityStatus = 'empty' | 'verified' | 'offline' | 'unavailable'

export interface IdentityState {
  profile: UserProfile | null
  roles: string[]
  scanner: ScannerIdentity | null
  savedBeforeFailure?: boolean
  status: IdentityStatus
}

export interface IdentityQuery<T> {
  data: T | null
  failed: boolean
  status: number
}

export interface IdentityHydrationServices {
  loadProfile: (authUserId: string) => Promise<IdentityQuery<UserProfile>>
  loadRoles: (profile: UserProfile) => Promise<IdentityQuery<string[]>>
  getCachedScanner: (authUserId: string) => ScannerIdentity | null
  cacheScanner: (identity: ScannerIdentity | null) => void
  scannerFor: (authUserId: string, profile: UserProfile, roles: string[]) => ScannerIdentity | null
  isOnline: () => boolean
}

export const emptyIdentity: IdentityState = { status: 'empty', profile: null, roles: [], scanner: null }

export function isTemporaryIdentityFailure(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500
}

export function createIdentityHydration(
  services: IdentityHydrationServices,
  publish: (identity: IdentityState, loading: boolean) => void,
) {
  let account: string | undefined
  let generation = 0

  function setAccount(id: string | undefined, signedOut: boolean) {
    generation++
    const previous = account
    account = id
    if (signedOut || (previous && previous !== id)) { services.cacheScanner(null) }
    if (!id || previous !== id) { publish(emptyIdentity, Boolean(id)) }
  }

  async function load(authUserId: string, afterSave = false) {
    // A retry from a previous session must not supersede the active request.
    if (authUserId !== account) { return }
    const request = ++generation
    const current = () => request === generation && account === authUserId

    function commit(identity: IdentityState, preserveCache = false) {
      if (!current()) { return }
      if (!preserveCache) { services.cacheScanner(identity.scanner) }
      publish(identity, false)
    }

    function unavailable(status: number) {
      const temporary = isTemporaryIdentityFailure(status)
      const scanner = temporary ? services.getCachedScanner(authUserId) : null
      commit({ ...emptyIdentity, status: 'unavailable', scanner, ...(afterSave ? { savedBeforeFailure: true } : null) }, temporary)
    }

    try {
      if (!services.isOnline()) { return unavailable(0) }
      const profileResult = await services.loadProfile(authUserId)
      if (!current()) { return }
      if (profileResult.failed) { return unavailable(profileResult.status) }
      if (!profileResult.data) { return commit(emptyIdentity) }

      const roleResult = await services.loadRoles(profileResult.data)
      if (!current()) { return }
      if (roleResult.failed) { return unavailable(roleResult.status) }
      const roles = roleResult.data ?? []
      const scanner = services.scannerFor(authUserId, profileResult.data, roles)
      commit({ status: services.isOnline() ? 'verified' : 'offline', profile: profileResult.data, roles, scanner })
      return profileResult.data
    } catch {
      if (current()) { unavailable(0) }
    }
  }

  function dispose() {
    generation++
    account = undefined
  }

  return { setAccount, load, dispose }
}
