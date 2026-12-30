import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from './apiError'
import type { UserProfile } from './types'

const apiMock = vi.hoisted(() => ({
  apiConfigured: true,
  apiRequest: vi.fn(),
}))

vi.mock('./api', () => apiMock)
vi.mock('./supabase', () => ({ supabase: { from: vi.fn() } }))

import { invalidateOrgFeedCache, loadOrgFeed, notifyOrgFeedInvalidation } from './orgFeed'
import { studentEvents } from './studentEvents'
import { supabase } from './supabase'

function makeProfile(orgId: number): UserProfile {
  return {
    id: 1,
    student_id: '2400001',
    last_name: 'Doe',
    first_name: 'Jane',
    middle_initial: null,
    section: 'AI11',
    year_level: '1st Year',
    gender: 'Female',
    date_of_birth: null,
    email: 'jane@example.org',
    contact: null,
    photo: null,
    password_hash: null,
    is_verified: 1,
    is_active: 1,
    is_admin: 0,
    is_super_admin: false,
    email_verification_token: null,
    email_verified_at: null,
    auth_user_id: 'auth-1',
    org_id: orgId,
    created_at: null,
    updated_at: null,
  }
}

beforeEach(() => {
  apiMock.apiConfigured = true
  apiMock.apiRequest.mockReset()
  invalidateOrgFeedCache()
})

describe('loadOrgFeed', () => {
  it('returns null when the API Worker is not configured', async () => {
    apiMock.apiConfigured = false
    const result = await loadOrgFeed(makeProfile(1))
    expect(result).toBeNull()
    expect(apiMock.apiRequest).not.toHaveBeenCalled()
  })

  it('fetches /api/org-feed once and deduplicates concurrent requests per profile', async () => {
    const profile = makeProfile(1)
    apiMock.apiRequest.mockResolvedValue({
      orgId: 1,
      events: [],
      totalEvents: 3,
      announcements: [],
      cachedAt: '2026-12-31T00:00:00Z',
    })

    const [first, second] = await Promise.all([loadOrgFeed(profile), loadOrgFeed(profile)])
    expect(apiMock.apiRequest).toHaveBeenCalledTimes(1)
    expect(apiMock.apiRequest).toHaveBeenCalledWith('/api/org-feed')
    expect(first?.totalEvents).toBe(3)
    expect(second?.totalEvents).toBe(3)
  })

  it('rejects mismatched organization payloads and does not cache the failure', async () => {
    const profile = makeProfile(1)
    apiMock.apiRequest.mockResolvedValueOnce({
      orgId: 2,
      events: [],
      totalEvents: 0,
      announcements: [],
      cachedAt: '2026-12-31T00:00:00Z',
    })
    await expect(loadOrgFeed(profile)).rejects.toThrow('current workspace')

    apiMock.apiRequest.mockResolvedValueOnce({
      orgId: 1,
      events: [],
      totalEvents: 5,
      announcements: [],
      cachedAt: '2026-12-31T00:01:00Z',
    })
    expect((await loadOrgFeed(profile))?.totalEvents).toBe(5)
  })

  it('returns null on Worker failure so callers fall back cleanly to Supabase', async () => {
    const profile = makeProfile(1)
    apiMock.apiRequest.mockRejectedValueOnce(new Error('503 Service Unavailable'))
    expect(await loadOrgFeed(profile)).toBeNull()

    apiMock.apiRequest.mockResolvedValueOnce({
      orgId: 1,
      events: [],
      totalEvents: 2,
      announcements: [],
      cachedAt: '2026-12-31T00:02:00Z',
    })
    expect((await loadOrgFeed(profile))?.totalEvents).toBe(2)
  })

  it('checks access again for student events and never falls back after a denial', async () => {
    const profile = makeProfile(1)
    apiMock.apiRequest.mockResolvedValueOnce({
      orgId: 1, events: [], totalEvents: 1, announcements: [], cachedAt: '2026-12-31T00:00:00Z',
    }).mockRejectedValueOnce(new ApiRequestError('Membership removed', 403))
    expect((await studentEvents(profile)).count).toBe(1)
    await expect(studentEvents(profile)).rejects.toMatchObject({ status: 403 })
    expect(apiMock.apiRequest).toHaveBeenCalledTimes(2)
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('discards an in-flight response when the workspace is reset', async () => {
    const profile = makeProfile(1)
    apiMock.apiRequest.mockResolvedValue({
      orgId: 1, events: [], totalEvents: 1, announcements: [], cachedAt: '2026-12-31T00:00:00Z',
    })
    const previous = loadOrgFeed(profile)
    invalidateOrgFeedCache()
    const current = loadOrgFeed(profile)
    await expect(previous).rejects.toThrow('current workspace')
    expect((await current)?.orgId).toBe(1)
  })

  it('holds the next feed read until the editor’s invalidation finishes', async () => {
    const profile = makeProfile(1)
    apiMock.apiRequest.mockResolvedValue({
      orgId: 1,
      events: [],
      totalEvents: 1,
      announcements: [],
      cachedAt: '2026-12-31T00:00:00Z',
    })
    let finish!: () => void
    apiMock.apiRequest.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve }))
    notifyOrgFeedInvalidation()
    expect(apiMock.apiRequest).toHaveBeenCalledWith('/api/org-feed/invalidate', { method: 'POST' })
    const read = loadOrgFeed(profile)
    expect(apiMock.apiRequest).toHaveBeenCalledTimes(1)
    finish()
    expect((await read)?.orgId).toBe(1)
    expect(apiMock.apiRequest).toHaveBeenCalledTimes(2)
  })
})
