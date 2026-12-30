import type { Env } from '../env'
import { rpc, SupabaseError } from './supabase'

const MEMBER_TTL_MS = 60_000
const MAX_MEMBER_ENTRIES = 2000
const FEED_TTL_SECONDS = 60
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

// Keep per-user membership lookups in isolate memory (0 KV writes/user) so
// 700+ students never exhaust Cloudflare KV's 1,000 writes/day free-tier cap.
const memberCache = new Map<string, { orgId: number; expires: number }>()
const inFlightFeeds = new Map<string, Promise<OrgFeedPayload>>()

export function resetOrgFeedCachesForTests(): void {
  memberCache.clear()
  inFlightFeeds.clear()
}

function supabaseBase(env: Env): string {
  return env.SUPABASE_URL.replace(/\/+$/, '')
}

function orgFeedKey(orgId: number): string {
  return `org-feed:${orgId}`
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

export async function resolveActiveOrg(
  env: Env,
  token: string,
  authUserId: string,
  options?: { bypassCache?: boolean; now?: number },
): Promise<number | null> {
  const now = options?.now ?? Date.now()
  const cacheKey = `${supabaseBase(env)}::${authUserId}`

  if (!options?.bypassCache) {
    const cached = memberCache.get(cacheKey)
    if (cached && cached.expires > now) {
      return cached.orgId
    }
    if (cached) {
      memberCache.delete(cacheKey)
    }
  }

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
  if (!current || typeof current.id !== 'number') {
    memberCache.delete(cacheKey)
    return null
  }

  if (memberCache.size >= MAX_MEMBER_ENTRIES && !memberCache.has(cacheKey)) {
    const oldest = memberCache.keys().next().value
    if (oldest !== undefined) {
      memberCache.delete(oldest)
    }
  }
  memberCache.set(cacheKey, { orgId: current.id, expires: now + MEMBER_TTL_MS })
  return current.id
}

async function fetchOrgFeedFromSupabase(env: Env, token: string, orgId: number): Promise<OrgFeedPayload> {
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

  if (env.ORG_FEED_CACHE) {
    try {
      await env.ORG_FEED_CACHE.put(orgFeedKey(orgId), JSON.stringify(payload), {
        expirationTtl: FEED_TTL_SECONDS,
      })
    } catch {
      // KV write/quota errors must not block feed reads.
    }
  }

  return payload
}

export async function getOrgFeed(
  env: Env,
  token: string,
  orgId: number,
): Promise<{ payload: OrgFeedPayload; cacheStatus: 'HIT' | 'MISS' | 'BYPASS' }> {
  const kvKey = orgFeedKey(orgId)
  if (env.ORG_FEED_CACHE) {
    try {
      const cached = await env.ORG_FEED_CACHE.get<unknown>(kvKey, 'json')
      if (isValidOrgFeedPayload(cached, orgId)) {
        return { payload: cached, cacheStatus: 'HIT' }
      }
    } catch {
      // Fall through to Supabase on KV read failure.
    }
  }

  const flightKey = `${supabaseBase(env)}::${orgId}`
  let pending = inFlightFeeds.get(flightKey)
  if (!pending) {
    pending = fetchOrgFeedFromSupabase(env, token, orgId).finally(() => {
      inFlightFeeds.delete(flightKey)
    })
    inFlightFeeds.set(flightKey, pending)
  }

  const payload = await pending
  return { payload, cacheStatus: env.ORG_FEED_CACHE ? 'MISS' : 'BYPASS' }
}

export async function invalidateOrgFeed(env: Env, orgId: number): Promise<void> {
  inFlightFeeds.delete(`${supabaseBase(env)}::${orgId}`)
  if (!env.ORG_FEED_CACHE) {
    return
  }
  try {
    await env.ORG_FEED_CACHE.delete(orgFeedKey(orgId))
  } catch {
    // Best-effort invalidation; TTL expires within 60 seconds.
  }
}

export async function canInvalidateOrgFeed(env: Env, token: string): Promise<boolean> {
  const [eventsAllowed, announcementsAllowed] = await Promise.all([
    rpc<boolean>(env, token, 'can_create_events', {}).catch(() => false),
    rpc<boolean>(env, token, 'can_post_announcements', {}).catch(() => false),
  ])
  return eventsAllowed === true || announcementsAllowed === true
}
