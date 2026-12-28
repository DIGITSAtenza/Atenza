import { describe, expect, it, vi } from 'vitest'
import { createIdentityRequestCoordinator, createIdentityResolver, emptyIdentity } from './hydration'
import type { IdentityHydrationServices, IdentityState } from './hydration'
import type { ScannerIdentity } from '../../lib/scannerIdentity'
import type { UserProfile } from '../../lib/types'

const profile: UserProfile = {
  id: 8,
  student_id: '0000008',
  last_name: 'Santos',
  first_name: 'Ana',
  middle_initial: null,
  section: 'BSIT 2A',
  year_level: '2',
  gender: '',
  date_of_birth: null,
  email: null,
  contact: null,
  photo: null,
  password_hash: null,
  is_verified: 1,
  is_active: 1,
  is_admin: 0,
  is_super_admin: false,
  email_verification_token: null,
  email_verified_at: null,
  auth_user_id: 'auth-8',
  org_id: 3,
  created_at: null,
  updated_at: null,
}
const scanner: ScannerIdentity = { id: 8, org_id: 3, auth_user_id: 'auth-8' }

function services(overrides: Partial<IdentityHydrationServices> = {}): IdentityHydrationServices {
  return {
    loadProfile: vi.fn(async () => ({ data: profile, failed: false, status: 200 })),
    loadRoles: vi.fn(async () => ({ data: ['Secretary'], failed: false, status: 200 })),
    getCachedScanner: vi.fn(() => scanner),
    cacheScanner: vi.fn(),
    scannerFor: vi.fn(() => scanner),
    isOnline: vi.fn(() => true),
    ...overrides,
  }
}

describe('identity hydration', () => {
  it('loads profile and active roles and caches a verified scanner identity', async () => {
    const dependencies = services()
    const result = await createIdentityResolver(dependencies)('auth-8')
    expect(result).toEqual({ status: 'verified', profile, roles: ['Secretary'], scanner })
    expect(dependencies.loadRoles).toHaveBeenCalledWith(profile)
    expect(dependencies.cacheScanner).toHaveBeenCalledWith(scanner)
  })

  it('returns empty and clears cached scanner coordinates when the profile is missing', async () => {
    const dependencies = services({ loadProfile: vi.fn(async () => ({ data: null, failed: false, status: 200 })) })
    await expect(createIdentityResolver(dependencies)('auth-8')).resolves.toEqual(emptyIdentity)
    expect(dependencies.cacheScanner).toHaveBeenCalledWith(null)
    expect(dependencies.loadRoles).not.toHaveBeenCalled()
  })

  it('uses same-user cached scanner coordinates only for temporary failures', async () => {
    const temporary = services({ loadProfile: vi.fn(async () => ({ data: null, failed: true, status: 503 })) })
    await expect(createIdentityResolver(temporary)('auth-8')).resolves.toMatchObject({ status: 'unavailable', scanner })
    expect(temporary.cacheScanner).not.toHaveBeenCalled()

    const revoked = services({ loadProfile: vi.fn(async () => ({ data: null, failed: true, status: 403 })) })
    await expect(createIdentityResolver(revoked)('auth-8')).resolves.toMatchObject({ status: 'unavailable', scanner: null })
    expect(revoked.cacheScanner).toHaveBeenCalledWith(null)
  })

  it('clears cached scanner coordinates when role hydration confirms revocation', async () => {
    const dependencies = services({ loadRoles: vi.fn(async () => ({ data: null, failed: true, status: 403 })) })
    await expect(createIdentityResolver(dependencies)('auth-8')).resolves.toMatchObject({ status: 'unavailable', profile: null, scanner: null })
    expect(dependencies.cacheScanner).toHaveBeenCalledWith(null)
  })

  it('returns offline with the verified profile if connectivity drops during role loading', async () => {
    let checks = 0
    const dependencies = services({ isOnline: vi.fn(() => ++checks === 1) })
    await expect(createIdentityResolver(dependencies)('auth-8')).resolves.toMatchObject({ status: 'offline', profile, scanner })
  })

  it('prevents an older account request from replacing the newest identity', async () => {
    let finishOld: ((identity: IdentityState) => void) | undefined
    const resolve = vi.fn((authUserId: string) => authUserId === 'old'
      ? new Promise<IdentityState>((done) => { finishOld = done })
      : Promise.resolve({ ...emptyIdentity, status: 'verified' as const, profile }))
    const coordinator = createIdentityRequestCoordinator(resolve)
    const oldRequest = coordinator.load('old')
    await expect(coordinator.load('new')).resolves.toMatchObject({ stale: false, identity: { profile, status: 'verified' } })
    if (!finishOld) { throw Error('Expected the old request to remain pending.') }
    finishOld({ ...emptyIdentity, status: 'verified', profile: { ...profile, auth_user_id: 'old' } })
    await expect(oldRequest).resolves.toEqual({ stale: true, identity: null })
  })
})
