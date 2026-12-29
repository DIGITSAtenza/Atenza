import { describe, expect, it, vi } from 'vitest'
import { createIdentityHydration, emptyIdentity } from './hydration'
import type { IdentityHydrationServices, IdentityQuery, IdentityState } from './hydration'
import { scannerFor } from '../../lib/scannerIdentity'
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
    scannerFor,
    isOnline: vi.fn(() => true),
    ...overrides,
  }
}

async function hydrate(dependencies: IdentityHydrationServices, afterSave = false) {
  const publish = vi.fn<(identity: IdentityState, loading: boolean) => void>()
  const hydration = createIdentityHydration(dependencies, publish)
  hydration.setAccount('auth-8', false)
  await hydration.load('auth-8', afterSave)
  expect(publish.mock.lastCall?.[1]).toBe(false)
  return publish.mock.lastCall?.[0]
}

function deferredQuery<T>() {
  let finish!: (result: IdentityQuery<T>) => void
  const pending = new Promise<IdentityQuery<T>>((resolve) => { finish = resolve })
  return { pending, finish }
}

describe('identity hydration', () => {
  it('loads profile and active roles and caches a verified scanner identity', async () => {
    const dependencies = services()
    const result = await hydrate(dependencies)
    expect(result).toEqual({ status: 'verified', profile, roles: ['Secretary'], scanner })
    expect(dependencies.loadRoles).toHaveBeenCalledWith(profile)
    expect(dependencies.cacheScanner).toHaveBeenCalledWith(scanner)
  })

  it('returns empty and clears cached scanner coordinates when the profile is missing', async () => {
    const dependencies = services({ loadProfile: vi.fn(async () => ({ data: null, failed: false, status: 200 })) })
    await expect(hydrate(dependencies)).resolves.toEqual(emptyIdentity)
    expect(dependencies.cacheScanner).toHaveBeenCalledWith(null)
    expect(dependencies.loadRoles).not.toHaveBeenCalled()
  })

  it('preserves a confirmed save notice on refresh failure without restoring permissions', async () => {
    const offline = services({ isOnline: () => false })
    await expect(hydrate(offline, true)).resolves.toMatchObject({
      status: 'unavailable', savedBeforeFailure: true, profile: null, roles: [],
    })
    expect((await hydrate(offline))?.savedBeforeFailure).toBeUndefined()
  })

  it('uses same-user cached scanner coordinates only for temporary failures', async () => {
    const temporary = services({ loadProfile: vi.fn(async () => ({ data: null, failed: true, status: 503 })) })
    await expect(hydrate(temporary)).resolves.toMatchObject({ status: 'unavailable', scanner })
    expect(temporary.cacheScanner).not.toHaveBeenCalled()

    const revoked = services({ loadProfile: vi.fn(async () => ({ data: null, failed: true, status: 403 })) })
    await expect(hydrate(revoked)).resolves.toMatchObject({ status: 'unavailable', scanner: null })
    expect(revoked.cacheScanner).toHaveBeenCalledWith(null)
  })

  it('clears cached scanner coordinates when role hydration confirms revocation', async () => {
    const dependencies = services({ loadRoles: vi.fn(async () => ({ data: null, failed: true, status: 403 })) })
    await expect(hydrate(dependencies)).resolves.toMatchObject({ status: 'unavailable', profile: null, scanner: null })
    expect(dependencies.cacheScanner).toHaveBeenCalledWith(null)
  })

  it('returns offline with the verified profile if connectivity drops during role loading', async () => {
    let checks = 0
    const dependencies = services({ isOnline: vi.fn(() => ++checks === 1) })
    await expect(hydrate(dependencies)).resolves.toMatchObject({ status: 'offline', profile, scanner })
  })

  it('keeps a revoked scanner out of offline fallback when an older role response arrives last', async () => {
    const old = deferredQuery<string[]>()
    const loadRoles = vi.fn<IdentityHydrationServices['loadRoles']>()
      .mockReturnValueOnce(old.pending)
      .mockResolvedValueOnce({ data: [], failed: false, status: 200 })
    let cached: ScannerIdentity | null = scanner
    let online = true
    const publish = vi.fn()
    const hydration = createIdentityHydration(services({
      loadRoles, isOnline: () => online,
      cacheScanner: (value) => { cached = value },
      getCachedScanner: () => cached,
    }), publish)
    hydration.setAccount('auth-8', false)
    const older = hydration.load('auth-8')
    await Promise.resolve()
    expect(loadRoles).toHaveBeenCalledOnce()
    await hydration.load('auth-8')
    expect(cached).toBeNull()
    old.finish({ data: ['Secretary'], failed: false, status: 200 })
    await older
    expect(cached).toBeNull()
    expect(publish).toHaveBeenCalledTimes(2)
    online = false
    await hydration.load('auth-8')
    expect(publish).toHaveBeenLastCalledWith({ ...emptyIdentity, status: 'unavailable' }, false)
  })

  it('ignores stale profile failures and retries from a previous account', async () => {
    const old = deferredQuery<UserProfile>()
    const loadProfile = vi.fn<IdentityHydrationServices['loadProfile']>()
      .mockReturnValueOnce(old.pending)
      .mockResolvedValue({ data: profile, failed: false, status: 200 })
    const dependencies = services({ loadProfile })
    const publish = vi.fn()
    const hydration = createIdentityHydration(dependencies, publish)
    hydration.setAccount('old', false)
    const older = hydration.load('old')
    hydration.setAccount('auth-8', false)
    expect(dependencies.cacheScanner).toHaveBeenCalledWith(null)
    const latest = hydration.load('auth-8')
    await hydration.load('old')
    await latest
    old.finish({ data: null, failed: true, status: 403 })
    await older
    expect(loadProfile).toHaveBeenCalledTimes(2)
    expect(dependencies.cacheScanner).toHaveBeenLastCalledWith(scanner)
    expect(publish).toHaveBeenLastCalledWith({ status: 'verified', profile, roles: ['Secretary'], scanner }, false)
  })

  it.each(['sign-out', 'session refresh', 'teardown'])('invalidates pending roles on %s', async (event) => {
    const old = deferredQuery<string[]>()
    const dependencies = services({ loadRoles: () => old.pending })
    const publish = vi.fn()
    const hydration = createIdentityHydration(dependencies, publish)
    hydration.setAccount('auth-8', false)
    const pending = hydration.load('auth-8')
    await Promise.resolve()
    if (event === 'teardown') { hydration.dispose() }
    else if (event === 'sign-out') { hydration.setAccount(undefined, true) }
    else { hydration.setAccount('auth-8', false) }
    old.finish({ data: ['Secretary'], failed: false, status: 200 })
    await pending
    expect(dependencies.cacheScanner).not.toHaveBeenCalledWith(scanner)
    expect(publish).toHaveBeenLastCalledWith(emptyIdentity, event !== 'sign-out')
  })
})
