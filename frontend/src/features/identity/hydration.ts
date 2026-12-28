import type { ScannerIdentity } from '../../lib/scannerIdentity'
import type { UserProfile } from '../../lib/types'

export type IdentityStatus = 'empty' | 'verified' | 'offline' | 'unavailable'

export interface IdentityState {
  profile: UserProfile | null
  roles: string[]
  scanner: ScannerIdentity | null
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

export function createIdentityResolver(services: IdentityHydrationServices) {
  function unavailable(authUserId: string, status: number): IdentityState {
    const temporary = isTemporaryIdentityFailure(status)
    if (!temporary) { services.cacheScanner(null) }
    return { ...emptyIdentity, status: 'unavailable', scanner: temporary ? services.getCachedScanner(authUserId) : null }
  }

  return async function resolveIdentity(authUserId: string): Promise<IdentityState> {
    try {
      if (!services.isOnline()) { return unavailable(authUserId, 0) }
      const profileResult = await services.loadProfile(authUserId)
      if (profileResult.failed) { return unavailable(authUserId, profileResult.status) }
      if (!profileResult.data) {
        services.cacheScanner(null)
        return emptyIdentity
      }

      const roleResult = await services.loadRoles(profileResult.data)
      if (roleResult.failed) { return unavailable(authUserId, roleResult.status) }
      const roles = roleResult.data ?? []
      const scanner = services.scannerFor(authUserId, profileResult.data, roles)
      services.cacheScanner(scanner)
      return { status: services.isOnline() ? 'verified' : 'offline', profile: profileResult.data, roles, scanner }
    } catch {
      return unavailable(authUserId, 0)
    }
  }
}

export function createIdentityRequestCoordinator(resolve: (authUserId: string) => Promise<IdentityState>) {
  let generation = 0
  return {
    invalidate: () => { generation++ },
    async load(authUserId: string): Promise<{ identity: IdentityState | null; stale: boolean }> {
      const request = ++generation
      const identity = await resolve(authUserId)
      const stale = request !== generation
      return { identity: stale ? null : identity, stale }
    },
  }
}
