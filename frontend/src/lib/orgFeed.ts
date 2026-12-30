import { apiConfigured, apiRequest } from './api'
import { ApiRequestError } from './apiError'
import type { StudentEvent } from './studentEvents'
import type { Announcement, UserProfile } from './types'

export type OrgFeedAnnouncement = Pick<
  Announcement,
  'id' | 'title' | 'message' | 'priority' | 'created_at' | 'event_id'
>

export interface OrgFeedPayload {
  orgId: number
  events: StudentEvent[]
  totalEvents: number
  announcements: OrgFeedAnnouncement[]
  cachedAt: string
}

// Only share simultaneous loads. Each subsequent read must recheck membership.
let pending = new WeakMap<UserProfile, Promise<OrgFeedPayload | null>>()
let invalidation: Promise<unknown> | undefined

function isValidPayload(value: unknown, expectedOrgId: number): value is OrgFeedPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  return (
    'orgId' in value &&
    value.orgId === expectedOrgId &&
    'events' in value &&
    Array.isArray(value.events) &&
    'announcements' in value &&
    Array.isArray(value.announcements) &&
    'totalEvents' in value &&
    typeof value.totalEvents === 'number' &&
    Number.isFinite(value.totalEvents)
  )
}

export function invalidateOrgFeedCache(): void {
  pending = new WeakMap()
}

export function loadOrgFeed(
  profile: UserProfile,
  options?: { fresh?: boolean },
): Promise<OrgFeedPayload | null> {
  if (!apiConfigured) {
    return Promise.resolve(null)
  }
  const existing = pending.get(profile)
  if (!options?.fresh && existing) {
    return existing
  }
  const orgId = profile.org_id
  async function read() {
    if (invalidation) { await invalidation }
    let data: unknown
    try {
      data = await apiRequest<unknown>('/api/org-feed')
    } catch (error) {
      // An explicit denial must not trigger a second read through the fallback.
      if (error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) { throw error }
      return null
    }
    if (pending.get(profile) !== request || profile.org_id !== orgId || !isValidPayload(data, orgId)) {
      throw new Error('The feed changed. Refresh to load the current workspace.')
    }
    return data
  }
  const request: Promise<OrgFeedPayload | null> = read().finally(() => {
    if (pending.get(profile) === request) { pending.delete(profile) }
  })
  pending.set(profile, request)
  return request
}

export function notifyOrgFeedInvalidation(): void {
  invalidateOrgFeedCache()
  if (apiConfigured) {
    // Wait for the editor's invalidation before its next read, without delaying the saved edit.
    const update = apiRequest('/api/org-feed/invalidate', { method: 'POST' }).catch(() => undefined)
    invalidation = update
    void update.then(() => {
      if (invalidation === update) { invalidation = undefined }
    })
  }
}
