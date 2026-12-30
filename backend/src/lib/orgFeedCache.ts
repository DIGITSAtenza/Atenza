import type { Env } from '../env'
import { coordinatedFill } from './coordinatedFill'
import { rpc, SupabaseError } from './supabase'

export const FEED_TTL_SECONDS = 60
const EVENT_COLUMNS =
  'id,org_id,event_id,event_name,event_date,status,description,venue,has_am_session,has_pm_session,am_timein_start,am_timein_cutoff,pm_timein_start,pm_timein_cutoff'
const ANNOUNCEMENT_COLUMNS = 'id,title,message,priority,created_at,event_id'

export interface OrgFeedEvent {
  id: number
  org_id?: number
  event_id: string
  event_name: string
  event_date: string
  status: string | null
  description: string | null
  venue: string | null
  has_am_session: number
  has_pm_session: number
  am_timein_start: string | null
  am_timein_cutoff: string | null
  pm_timein_start: string | null
  pm_timein_cutoff: string | null
}

export interface OrgFeedAnnouncement {
  id: number
  title: string
  message: string | null
  priority: string
  created_at: string | null
  event_id: string
}

export interface OrgFeedPayload {
  orgId: number
  events: OrgFeedEvent[]
  totalEvents: number
  announcements: OrgFeedAnnouncement[]
  cachedAt: string
}

interface OrgSummary {
  id?: unknown
  is_active?: unknown
  current?: unknown
}

const inFlightFeeds = new Map<string, Promise<OrgFeedPayload>>()

export function resetOrgFeedCachesForTests(): void {
  inFlightFeeds.clear()
}

function supabaseBase(env: Env): string {
  return env.SUPABASE_URL.replace(/\/+$/, '')
}

function generationKey(orgId: number): string {
  return `org-feed-generation:${orgId}`
}

function isValidOrgFeedPayload(value: unknown, orgId: number): value is OrgFeedPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const candidate = value as Partial<OrgFeedPayload>
  return (
    candidate.orgId === orgId &&
    Array.isArray(candidate.events) &&
    Array.isArray(candidate.announcements) &&
    typeof candidate.totalEvents === 'number' &&
    Number.isFinite(candidate.totalEvents) &&
    typeof candidate.cachedAt === 'string'
  )
}

function parseExactCount(contentRange: string | null, fallback: number): number {
  if (!contentRange) {
    return fallback
  }
  const match = /\/(\d+)$/.exec(contentRange)
  const parsed = match?.[1] ? Number(match[1]) : Number.NaN
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback
}

async function readUserError(response: Response): Promise<{ message: string; code?: string }> {
  try {
    const data = await response.json<{ message?: unknown; error?: unknown; code?: unknown }>()
    const message = data.message ?? data.error
    const code = typeof data.code === 'string' ? data.code : undefined
    if (message) {
      return { message: String(message), code }
    }
  } catch {
    // Fall through to status text.
  }
  return { message: response.statusText || `HTTP ${response.status}` }
}

async function fetchUserJsonWithRange<T>(
  env: Env,
  token: string,
  path: string,
  prefer?: string,
): Promise<{ data: T; contentRange: string | null }> {
  const headers: Record<string, string> = {
    apikey: env.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  }
  if (prefer) {
    headers.Prefer = prefer
  }
  const response = await fetch(`${supabaseBase(env)}${path}`, { headers })
  if (!response.ok) {
    const err = await readUserError(response)
    throw new SupabaseError(err.message, response.status, err.code)
  }
  const data = await response.json<T>()
  return { data, contentRange: response.headers.get('content-range') }
}

// Membership and the selected workspace can change without a new access token.
export async function resolveActiveOrg(env: Env, token: string): Promise<number | null> {
  const rows = await rpc<OrgSummary[]>(env, token, 'list_my_organizations', {})
  if (!Array.isArray(rows)) {
    return null
  }
  const current = rows.find(
    (row) =>
      row.current === true &&
      row.is_active === true &&
      typeof row.id === 'number' &&
      Number.isSafeInteger(row.id) &&
      row.id > 0,
  )
  return typeof current?.id === 'number' ? current.id : null
}

export async function fetchOrgFeedFromSupabase(
  env: Env,
  token: string,
  orgId: number,
  cacheKey: string | null,
): Promise<OrgFeedPayload> {
  const [eventsResult, announcementsResult] = await Promise.all([
    fetchUserJsonWithRange<OrgFeedEvent[]>(
      env,
      token,
      `/rest/v1/events?select=${EVENT_COLUMNS}&org_id=eq.${orgId}&order=event_date.desc,id.desc&limit=200`,
      'count=exact',
    ),
    fetchUserJsonWithRange<OrgFeedAnnouncement[]>(
      env,
      token,
      `/rest/v1/announcements?select=${ANNOUNCEMENT_COLUMNS}&org_id=eq.${orgId}&order=created_at.desc&limit=50`,
    ),
  ])

  const events = Array.isArray(eventsResult.data) ? eventsResult.data : []
  const announcements = Array.isArray(announcementsResult.data) ? announcementsResult.data : []
  const payload: OrgFeedPayload = {
    orgId,
    events,
    totalEvents: parseExactCount(eventsResult.contentRange, events.length),
    announcements,
    cachedAt: new Date().toISOString(),
  }

  if (cacheKey && env.ORG_FEED_CACHE) {
    try {
      await env.ORG_FEED_CACHE.put(cacheKey, JSON.stringify(payload), {
        expirationTtl: FEED_TTL_SECONDS,
      })
    } catch {
      // KV write/quota errors must not block feed reads.
    }
  }

  return payload
}

async function fillOrgFeed(env: Env, token: string, orgId: number, cacheKey: string | null) {
  const response = cacheKey && await coordinatedFill(env, cacheKey, { Authorization: `Bearer ${token}` })
  if (!response) {
    return fetchOrgFeedFromSupabase(env, token, orgId, cacheKey)
  }
  if (!response.ok) {
    throw new SupabaseError('Unable to populate feed', response.status)
  }
  const payload = await response.json<unknown>()
  if (!isValidOrgFeedPayload(payload, orgId)) {
    throw new SupabaseError('Unexpected feed payload', 502)
  }
  return payload
}

export async function getOrgFeed(
  env: Env,
  token: string,
  orgId: number,
): Promise<{ payload: OrgFeedPayload; cacheStatus: 'HIT' | 'MISS' | 'BYPASS' }> {
  // Pin the read and its eventual write to the same generation across Worker isolates.
  let cacheKey: string | null = null
  if (env.ORG_FEED_CACHE) {
    try {
      const generation = await env.ORG_FEED_CACHE.get<string>(generationKey(orgId), 'json')
      cacheKey = `org-feed:${orgId}:${generation ?? 'initial'}`
      const cached = await env.ORG_FEED_CACHE.get<unknown>(cacheKey, 'json')
      if (isValidOrgFeedPayload(cached, orgId)) {
        return { payload: cached, cacheStatus: 'HIT' }
      }
    } catch {
      cacheKey = null
    }
  }

  const flightKey = `${supabaseBase(env)}::${cacheKey ?? `bypass:${orgId}`}`
  let pending = inFlightFeeds.get(flightKey)
  if (!pending) {
    pending = fillOrgFeed(env, token, orgId, cacheKey).finally(() => {
      if (inFlightFeeds.get(flightKey) === pending) {
        inFlightFeeds.delete(flightKey)
      }
    })
    inFlightFeeds.set(flightKey, pending)
  }

  const payload = await pending
  return { payload, cacheStatus: cacheKey ? 'MISS' : 'BYPASS' }
}

export async function invalidateOrgFeed(env: Env, orgId: number): Promise<void> {
  inFlightFeeds.delete(`${supabaseBase(env)}::bypass:${orgId}`)
  // Only invalidations write this pointer. Older payloads expire on their own.
  await env.ORG_FEED_CACHE?.put(generationKey(orgId), JSON.stringify(crypto.randomUUID()))
}

export async function canInvalidateOrgFeed(env: Env, token: string): Promise<boolean> {
  const [eventsAllowed, announcementsAllowed] = await Promise.all([
    rpc<boolean>(env, token, 'can_create_events', {}).catch(() => false),
    rpc<boolean>(env, token, 'can_post_announcements', {}).catch(() => false),
  ])
  return eventsAllowed === true || announcementsAllowed === true
}
