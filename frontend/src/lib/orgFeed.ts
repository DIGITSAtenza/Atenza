import { apiConfigured, apiRequest } from './api'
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

const CACHE_TTL_MS = 60_000
let cache = new WeakMap<UserProfile, { expires: number; request: Promise<OrgFeedPayload | null> }>()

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
  cache = new WeakMap()
}

export function loadOrgFeed(
  profile: UserProfile,
  options?: { fresh?: boolean },
): Promise<OrgFeedPayload | null> {
  if (!apiConfigured) {
    return Promise.resolve(null)
  }
  const existing = cache.get(profile)
  if (!options?.fresh && existing && existing.expires > Date.now()) {
    return existing.request
  }
  const request = apiRequest<unknown>('/api/org-feed').then(
    (data) => {
      if (isValidPayload(data, profile.org_id)) {
        return data
      }
      if (cache.get(profile)?.request === request) {
        cache.delete(profile)
      }
      return null
    },
    () => {
      if (cache.get(profile)?.request === request) {
        cache.delete(profile)
      }
      return null
    },
  )
  cache.set(profile, { expires: Date.now() + CACHE_TTL_MS, request })
  return request
}

export function notifyOrgFeedInvalidation(): void {
  invalidateOrgFeedCache()
  if (apiConfigured) {
    void apiRequest('/api/org-feed/invalidate', { method: 'POST' }).catch(() => undefined)
  }
}
