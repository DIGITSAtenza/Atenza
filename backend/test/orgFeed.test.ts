import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, OrgFeedFill } from '../src/index'
import type { Env, OrgFeedKv } from '../src/env'
import { resetJwksCacheForTests } from '../src/lib/jwks'
import { getOrgFeed, invalidateOrgFeed, resetOrgFeedCachesForTests } from '../src/lib/orgFeedCache'

const app = createApp()
const SUPABASE_URL = 'https://example.supabase.co'
const USER_A = '11111111-1111-4111-8111-111111111111'
const USER_B = '22222222-2222-4222-8222-222222222222'
const USER_INACTIVE = '33333333-3333-4333-8333-333333333333'

interface MemoryKvOptions {
  expirationTtl?: number
}

interface TestJwtHeader {
  alg: string
  kid?: string
  typ?: string
}

interface TestJwtPayload {
  sub: string
  iss: string
  aud: string
  exp: number
  email?: string
}

function createMemoryKv() {
  const store = new Map<string, string>()
  const puts: { key: string; value: string; options?: MemoryKvOptions }[] = []
  const kv: OrgFeedKv = {
    async get<ExpectedValue = unknown>(key: string, _type: 'json'): Promise<ExpectedValue | null> {
      const value = store.get(key)
      if (value === undefined) {
        return null
      }
      return (await new Response(value).json<ExpectedValue>())
    },
    async put(key: string, value: string, options?: MemoryKvOptions): Promise<void> {
      store.set(key, value)
      puts.push({ key, value, options })
    },
  }
  return { kv, store, puts }
}

function bindFills(env: Env) {
  const objects = new Map<string, OrgFeedFill>()
  const getByName = vi.fn((name: string) => {
    let object = objects.get(name)
    if (!object) {
      object = new OrgFeedFill({ id: { name } }, env)
      objects.set(name, object)
    }
    return object
  })
  env.ORG_FEED_FILLS = { getByName }
  return getByName
}

function toBase64Url(input: ArrayBuffer | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll(/=+$/g, '')
}

async function generateEs256Key(kid: string) {
  const generated = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )
  if (!('publicKey' in generated) || !('privateKey' in generated)) {
    throw new Error('Expected ECDSA key pair')
  }
  const exported = await crypto.subtle.exportKey('jwk', generated.publicKey)
  if ('byteLength' in exported) {
    throw new Error('Expected JWK export')
  }
  const publicJwk: JsonWebKey & { kid: string; alg: string; use: string } = {
    kty: exported.kty,
    crv: exported.crv,
    x: exported.x,
    y: exported.y,
    kid,
    alg: 'ES256',
    use: 'sig',
  }
  return {
    kid,
    privateKey: generated.privateKey,
    publicJwk,
  }
}

async function signJwt(
  privateKey: CryptoKey,
  header: TestJwtHeader,
  payload: TestJwtPayload,
): Promise<string> {
  const encodedHeader = toBase64Url(JSON.stringify(header))
  const encodedPayload = toBase64Url(JSON.stringify(payload))
  const signingInput = `${encodedHeader}.${encodedPayload}`
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    new TextEncoder().encode(signingInput),
  )
  return `${signingInput}.${toBase64Url(signature)}`
}

function makeFakeHs256Jwt(sub: string): string {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = toBase64Url(
    JSON.stringify({
      sub,
      iss: `${SUPABASE_URL}/auth/v1`,
      aud: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  )
  return `${header}.${payload}.fake-signature`
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function sampleEvent(orgId: number, id: number) {
  return {
    id,
    org_id: orgId,
    event_id: `EVT-20261231-${String(id).padStart(6, '0')}`,
    event_name: `Event ${id}`,
    event_date: '2026-12-31',
    status: 'upcoming',
    description: null,
    venue: 'Gym',
    has_am_session: 1,
    has_pm_session: 0,
    am_timein_start: '08:00',
    am_timein_cutoff: '08:30',
    pm_timein_start: null,
    pm_timein_cutoff: null,
  }
}

function sampleAnnouncement(id: number) {
  return {
    id,
    title: `Announcement ${id}`,
    message: 'Welcome',
    priority: 'normal',
    created_at: '2026-12-31T00:00:00Z',
    event_id: 'EVT-20261231-000001',
  }
}

beforeEach(() => {
  resetJwksCacheForTests()
  resetOrgFeedCachesForTests()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('GET /api/org-feed', () => {
  it('rejects requests without a bearer token', async () => {
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
    }
    const response = await app.request('/api/org-feed', undefined, env)
    expect(response.status).toBe(401)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  })

  it('rechecks membership on every hit while reusing signing keys and feed data', async () => {
    const key = await generateEs256Key('kid-1')
    const { kv, puts } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      ORG_FEED_CACHE: kv,
    }
    const now = Math.floor(Date.now() / 1000)
    const token = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1', typ: 'JWT' },
      { sub: USER_A, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return jsonResponse({ keys: [key.publicJwk] })
      }
      if (url.endsWith('/rest/v1/rpc/list_my_organizations')) {
        return jsonResponse([{ id: 1, is_active: true, current: true }])
      }
      if (url.includes('/rest/v1/events?')) {
        return jsonResponse([sampleEvent(1, 1)], 200, { 'content-range': '0-0/42' })
      }
      if (url.includes('/rest/v1/announcements?')) {
        return jsonResponse([sampleAnnouncement(10)])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const first = await app.request('/api/org-feed', { headers: { Authorization: `Bearer ${token}` } }, env)
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toBe('private, no-store')
    expect(first.headers.get('x-org-feed-cache')).toBe('MISS')
    const body1 = await first.json<{
      orgId: number
      totalEvents: number
      events: unknown[]
      announcements: unknown[]
    }>()
    expect(body1.orgId).toBe(1)
    expect(body1.totalEvents).toBe(42)
    expect(body1.events).toHaveLength(1)
    expect(body1.announcements).toHaveLength(1)

    // Verify per-user membership is NEVER written to KV (preserves 1,000 writes/day cap).
    expect(puts.some((p) => p.key.startsWith('member:'))).toBe(false)
    const feedPut = puts.find((p) => p.key.startsWith('org-feed:1:'))
    expect(feedPut?.options?.expirationTtl).toBe(60)
    expect(puts.find((p) => p.key === 'jwks:v1')?.options?.expirationTtl).toBe(3600)

    fetchMock.mockClear()
    const second = await app.request('/api/org-feed', { headers: { Authorization: `Bearer ${token}` } }, env)
    expect(second.status).toBe(200)
    expect(second.headers.get('x-org-feed-cache')).toBe('HIT')
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `${SUPABASE_URL}/rest/v1/rpc/list_my_organizations`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bearer ${token}` }) }),
    )
  })

  it('honors a workspace switch and subsequent removal even while both feeds are warm', async () => {
    const { kv, store } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL, SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ORG_FEED_CACHE: kv,
    }
    const key = await generateEs256Key('membership')
    const token = await signJwt(key.privateKey, { alg: 'ES256', kid: key.kid }, {
      sub: USER_A, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600,
    })
    let current = 1
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/jwks.json')) { return jsonResponse({ keys: [key.publicJwk] }) }
      if (url.endsWith('/list_my_organizations')) {
        return jsonResponse(current ? [{ id: current, current: true, is_active: true }] : [])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    for (const orgId of [1, 2]) {
      store.set(`org-feed:${orgId}:initial`, JSON.stringify({
        orgId, events: [sampleEvent(orgId, orgId)], announcements: [], totalEvents: 1, cachedAt: 'now',
      }))
    }
    const read = () => app.request('/api/org-feed', { headers: { Authorization: `Bearer ${token}` } }, env)
    expect(await (await read()).json()).toMatchObject({ orgId: 1 })
    current = 2
    expect(await (await read()).json()).toMatchObject({ orgId: 2 })
    current = 0
    expect((await read()).status).toBe(403)
  })

  it('rejects expired, tampered, and wrong-issuer JWTs with 401', async () => {
    const key = await generateEs256Key('kid-1')
    const { kv } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      ORG_FEED_CACHE: kv,
    }
    const fetchMock = vi.fn(async () => jsonResponse({ keys: [key.publicJwk] }))
    vi.stubGlobal('fetch', fetchMock)

    const now = Math.floor(Date.now() / 1000)
    const expired = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_A, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now - 10 },
    )
    const wrongIss = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_A, iss: 'https://other.supabase.co/auth/v1', aud: 'authenticated', exp: now + 3600 },
    )
    const valid = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_A, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )
    const parts = valid.split('.')
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]?.slice(0, -2)}AA`

    for (const token of [expired, wrongIss, tampered]) {
      const response = await app.request('/api/org-feed', { headers: { Authorization: `Bearer ${token}` } }, env)
      expect(response.status).toBe(401)
    }
  })

  it.each([false, true])('refreshes unknown signing keys with coordination=%s', async (coordinated) => {
    const oldKey = await generateEs256Key('kid-old')
    const newKey = await generateEs256Key('kid-new')
    const { kv } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      ORG_FEED_CACHE: kv,
    }
    if (coordinated) {
      bindFills(env)
    }
    let jwksCalls = 0
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        jwksCalls += 1
        return jsonResponse({ keys: jwksCalls === 1 ? [oldKey.publicJwk] : [oldKey.publicJwk, newKey.publicJwk] })
      }
      if (url.endsWith('/rest/v1/rpc/list_my_organizations')) {
        return jsonResponse([{ id: 1, is_active: true, current: true }])
      }
      if (url.includes('/rest/v1/events?')) {
        return jsonResponse([sampleEvent(1, 1)], 200, { 'content-range': '0-0/1' })
      }
      if (url.includes('/rest/v1/announcements?')) {
        return jsonResponse([])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const now = Math.floor(Date.now() / 1000)
    const oldToken = await signJwt(
      oldKey.privateKey,
      { alg: 'ES256', kid: 'kid-old' },
      { sub: USER_A, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )
    const newToken = await signJwt(
      newKey.privateKey,
      { alg: 'ES256', kid: 'kid-new' },
      { sub: USER_B, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )

    expect((await app.request('/api/org-feed', { headers: { Authorization: `Bearer ${oldToken}` } }, env)).status).toBe(200)
    expect((await app.request('/api/org-feed', { headers: { Authorization: `Bearer ${newToken}` } }, env)).status).toBe(200)
    expect(jwksCalls).toBe(2)
  })

  it('falls back to /auth/v1/user for HS256 tokens and degrades cleanly without KV binding', async () => {
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
    }
    const token = makeFakeHs256Jwt(USER_A)
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/user')) {
        return jsonResponse({ id: USER_A, email: 'a@example.org' })
      }
      if (url.endsWith('/rest/v1/rpc/list_my_organizations')) {
        return jsonResponse([{ id: 1, is_active: true, current: true }])
      }
      if (url.includes('/rest/v1/events?')) {
        return jsonResponse([sampleEvent(1, 5)], 200, { 'content-range': '0-0/1' })
      }
      if (url.includes('/rest/v1/announcements?')) {
        return jsonResponse([])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await app.request('/api/org-feed', { headers: { Authorization: `Bearer ${token}` } }, env)
    expect(response.status).toBe(200)
    expect(response.headers.get('x-org-feed-cache')).toBe('BYPASS')
  })

  it('coalesces concurrent misses and isolates cached feeds per organization', async () => {
    const key = await generateEs256Key('kid-1')
    const { kv } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      ORG_FEED_CACHE: kv,
    }
    let org1EventFetches = 0
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      const auth = new Headers(init?.headers).get('Authorization')
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return jsonResponse({ keys: [key.publicJwk] })
      }
      if (url.endsWith('/rest/v1/rpc/list_my_organizations')) {
        if (auth === `Bearer ${tokenB}`) {
          return jsonResponse([{ id: 2, is_active: true, current: true }])
        }
        return jsonResponse([{ id: 1, is_active: true, current: true }])
      }
      if (url.includes('/rest/v1/events?')) {
        if (url.includes('org_id=eq.1')) {
          org1EventFetches += 1
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 20)
          })
          return jsonResponse([sampleEvent(1, 101)], 200, { 'content-range': '0-0/1' })
        }
        return jsonResponse([sampleEvent(2, 202)], 200, { 'content-range': '0-0/1' })
      }
      if (url.includes('/rest/v1/announcements?')) {
        return jsonResponse([])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const now = Math.floor(Date.now() / 1000)
    const tokenA = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_A, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )
    const tokenB = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_B, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )

    const [res1, res2, resB] = await Promise.all([
      app.request('/api/org-feed', { headers: { Authorization: `Bearer ${tokenA}` } }, env),
      app.request('/api/org-feed', { headers: { Authorization: `Bearer ${tokenA}` } }, env),
      app.request('/api/org-feed', { headers: { Authorization: `Bearer ${tokenB}` } }, env),
    ])
    expect(org1EventFetches).toBe(1)
    expect((await res1.json<{ orgId: number }>()).orgId).toBe(1)
    expect((await res2.json<{ orgId: number }>()).orgId).toBe(1)
    expect((await resB.json<{ events: { id: number }[] }>()).events[0]?.id).toBe(202)
  })

  it('coalesces concurrent cold-start JWKS fetches into a single request and KV write', async () => {
    const key = await generateEs256Key('kid-1')
    const { kv, puts } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      ORG_FEED_CACHE: kv,
    }
    let jwksCalls = 0
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        jwksCalls += 1
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 20)
        })
        return jsonResponse({ keys: [key.publicJwk] })
      }
      if (url.endsWith('/rest/v1/rpc/list_my_organizations')) {
        return jsonResponse([{ id: 1, is_active: true, current: true }])
      }
      if (url.includes('/rest/v1/events?')) {
        return jsonResponse([sampleEvent(1, 1)], 200, { 'content-range': '0-0/1' })
      }
      if (url.includes('/rest/v1/announcements?')) {
        return jsonResponse([])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const now = Math.floor(Date.now() / 1000)
    const tokenA = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_A, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )
    const tokenB = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_B, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )

    const [resA, resB] = await Promise.all([
      app.request('/api/org-feed', { headers: { Authorization: `Bearer ${tokenA}` } }, env),
      app.request('/api/org-feed', { headers: { Authorization: `Bearer ${tokenB}` } }, env),
    ])
    expect(resA.status).toBe(200)
    expect(resB.status).toBe(200)
    expect(jwksCalls).toBe(1)
    expect(puts.filter((p) => p.key === 'jwks:v1')).toHaveLength(1)
  })

  it('returns 403 for inactive org/membership and does not cache the denial', async () => {
    const key = await generateEs256Key('kid-1')
    const { kv, puts } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      ORG_FEED_CACHE: kv,
    }
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        return jsonResponse({ keys: [key.publicJwk] })
      }
      if (url.endsWith('/rest/v1/rpc/list_my_organizations')) {
        return jsonResponse([{ id: 1, is_active: false, current: true }])
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const now = Math.floor(Date.now() / 1000)
    const token = await signJwt(
      key.privateKey,
      { alg: 'ES256', kid: 'kid-1' },
      { sub: USER_INACTIVE, iss: `${SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: now + 3600 },
    )
    const response = await app.request('/api/org-feed', { headers: { Authorization: `Bearer ${token}` } }, env)
    expect(response.status).toBe(403)
    expect(puts.some((p) => p.key.startsWith('org-feed:'))).toBe(false)
  })
})

function setupCoordinatedEnv() {
  const { kv, store, puts } = createMemoryKv()
  const env: Env = {
    SUPABASE_URL,
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
    ORG_FEED_CACHE: kv,
  }
  return { env, store, puts, getByName: bindFills(env) }
}

describe('shared cold fills', () => {
  it('shares a single fill across independent callers and late KV misses until the TTL', async () => {
    vi.useFakeTimers()
    const { env, store, puts, getByName } = setupCoordinatedEnv()
    const origin = vi.fn(async (url: string) => (
      url.includes('/events?')
        ? jsonResponse([sampleEvent(1, 1)])
        : jsonResponse([sampleAnnouncement(1)])
    ))
    vi.stubGlobal('fetch', origin)

    // Call the object directly so the module-local in-flight map cannot mask duplicate work.
    const key = 'org-feed:1:initial'
    const fill = getByName(key)
    const responses = await Promise.all(Array.from({ length: 500 }, async (_, i) => {
      const response = await fill.fetch(new Request('https://fill.internal/', {
        headers: { Authorization: `Bearer student-${i}` },
      }))
      return response.json<{ orgId: number }>()
    }))
    expect(responses.every((r) => r.orgId === 1)).toBe(true)
    expect(origin).toHaveBeenCalledTimes(2)
    expect(puts).toHaveLength(1)
    expect(puts[0]?.value).not.toContain('student-')
    expect((await getOrgFeed(env, 'student', 1)).cacheStatus).toBe('HIT')
    expect(getByName).toHaveBeenCalledTimes(1)

    // Simulate a late edge miss before KV propagation finishes.
    store.delete(key)
    const late = await getOrgFeed(env, 'student', 1)
    expect(late.payload.orgId).toBe(1)
    expect(origin).toHaveBeenCalledTimes(2)
    expect(puts).toHaveLength(1)

    // After the 60s TTL expires, the next miss repopulates fresh data once.
    vi.advanceTimersByTime(60_000)
    await getOrgFeed(env, 'student', 1)
    expect(origin).toHaveBeenCalledTimes(4)
    expect(puts).toHaveLength(2)
  })

  it('coalesces cold-start JWKS fills and throttles repeated forced refreshes across isolates', async () => {
    vi.useFakeTimers()
    const { puts, getByName } = setupCoordinatedEnv()
    const key1 = await generateEs256Key('kid-1')
    const key2 = await generateEs256Key('kid-2')
    let jwksCalls = 0
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/.well-known/jwks.json')) {
        jwksCalls += 1
        return jsonResponse({ keys: jwksCalls === 1 ? [key1.publicJwk] : [key1.publicJwk, key2.publicJwk] })
      }
      throw new Error(`Unexpected fetch: ${url}`)
    }))

    const fill = getByName('jwks:v1')
    const coldResponses = await Promise.all(
      Array.from({ length: 12 }, () => fill.fetch(new Request('https://fill.internal/'))),
    )
    expect(coldResponses.every((res) => res.ok)).toBe(true)
    expect(jwksCalls).toBe(1)
    expect(puts.filter((p) => p.key === 'jwks:v1')).toHaveLength(1)

    // First forced refresh (unknown kid) fetches fresh keys once across concurrent isolates.
    const forced = await Promise.all(
      Array.from({ length: 6 }, () => fill.fetch(new Request('https://fill.internal/', {
        headers: { 'Cache-Control': 'no-cache' },
      }))),
    )
    expect(forced.every((res) => res.ok)).toBe(true)
    expect(jwksCalls).toBe(2)

    // Repeated forced refreshes within the 60s cooldown reuse the recent keys without hitting Supabase.
    const throttled = await fill.fetch(new Request('https://fill.internal/', {
      headers: { 'Cache-Control': 'no-cache' },
    }))
    expect(throttled.ok).toBe(true)
    expect(jwksCalls).toBe(2)

    // Once the cooldown elapses, another forced refresh is allowed.
    vi.advanceTimersByTime(60_000)
    const afterCooldown = await fill.fetch(new Request('https://fill.internal/', {
      headers: { 'Cache-Control': 'no-cache' },
    }))
    expect(afterCooldown.ok).toBe(true)
    expect(jwksCalls).toBe(3)
  })

  it('rejects unauthenticated or malformed feed fill requests even when recent data is warm', async () => {
    const { getByName } = setupCoordinatedEnv()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (
      url.includes('/events?')
        ? jsonResponse([sampleEvent(1, 1)])
        : jsonResponse([sampleAnnouncement(1)])
    )))

    const fill = getByName('org-feed:1:initial')
    const warm = await fill.fetch(new Request('https://fill.internal/', {
      headers: { Authorization: 'Bearer valid-student' },
    }))
    expect(warm.status).toBe(200)

    const missingAuth = await fill.fetch(new Request('https://fill.internal/'))
    expect(missingAuth.status).toBe(400)

    const badKey = await getByName('org-feed:0:initial').fetch(new Request('https://fill.internal/', {
      headers: { Authorization: 'Bearer valid-student' },
    }))
    expect(badKey.status).toBe(400)
  })

  it('does not retry an upstream denial or retain a failed fill', async () => {
    const { env, puts } = setupCoordinatedEnv()
    const origin = vi.fn(async () => jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
    vi.stubGlobal('fetch', origin)
    await expect(getOrgFeed(env, 'expired', 1)).rejects.toMatchObject({ status: 401 })
    expect(origin).toHaveBeenCalledTimes(2)
    expect(puts).toHaveLength(0)
    expect((await getOrgFeed(env, 'valid', 1)).payload.orgId).toBe(1)
    expect(puts).toHaveLength(1)
  })

  it('keeps local coalescing available if the binding is unreachable', async () => {
    const { env, getByName } = setupCoordinatedEnv()
    getByName.mockImplementation(() => {
      throw new Error('unreachable')
    })
    const origin = vi.fn(async () => jsonResponse([]))
    vi.stubGlobal('fetch', origin)
    await Promise.all([getOrgFeed(env, 'a', 1), getOrgFeed(env, 'b', 1)])
    expect(origin).toHaveBeenCalledTimes(2)
  })
})

describe('POST /api/org-feed/invalidate', () => {
  it.each([false, true])('isolates pre-invalidation fills with coordination=%s', async (coordinated) => {
    const { kv } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL, SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ORG_FEED_CACHE: kv,
    }
    if (coordinated) {
      bindFills(env)
    }
    let release!: () => void
    let started!: () => void
    const blocked = new Promise<void>((resolve) => { release = resolve })
    const loading = new Promise<void>((resolve) => { started = resolve })
    let version = 1
    vi.stubGlobal('fetch', async (input: string | URL | Request) => {
      const snapshot = version
      if (String(input).includes('/events?')) {
        if (snapshot === 1) {
          started()
          await blocked
        }
        return jsonResponse([sampleEvent(1, snapshot)])
      }
      return jsonResponse([sampleAnnouncement(snapshot)])
    })
    const read = () => getOrgFeed(env, 'student', 1)
    const previous = read()
    await loading
    version = 2
    await invalidateOrgFeed(env, 1)
    expect((await read()).payload.events[0]?.id).toBe(2)
    release()
    await previous
    const result = await read()
    expect(result.cacheStatus).toBe('HIT')
    expect(result.payload.events[0]?.id).toBe(2)
    expect(result.payload.announcements[0]?.id).toBe(2)
  })

  it('blocks regular students with 403 and lets officers invalidate their active org key', async () => {
    const { kv, puts } = createMemoryKv()
    const env: Env = {
      SUPABASE_URL,
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'service',
      ORG_FEED_CACHE: kv,
    }

    let isOfficer = false
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/auth/v1/user')) {
        return jsonResponse({ id: USER_A, email: 'user@example.org' })
      }
      if (url.endsWith('/rest/v1/rpc/list_my_organizations')) {
        return jsonResponse([{ id: 1, is_active: true, current: true }])
      }
      if (url.endsWith('/rest/v1/rpc/can_create_events')) {
        return jsonResponse(false)
      }
      if (url.endsWith('/rest/v1/rpc/can_post_announcements')) {
        return jsonResponse(isOfficer)
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const denied = await app.request(
      '/api/org-feed/invalidate',
      { method: 'POST', headers: { Authorization: 'Bearer tok' } },
      env,
    )
    expect(denied.status).toBe(403)
    expect(puts).toEqual([])

    isOfficer = true
    const allowed = await app.request(
      '/api/org-feed/invalidate',
      { method: 'POST', headers: { Authorization: 'Bearer tok' } },
      env,
    )
    expect(allowed.status).toBe(200)
    expect(puts.map((put) => put.key)).toEqual(['org-feed-generation:1'])
    vi.spyOn(kv, 'put').mockRejectedValueOnce(new Error('KV unavailable'))
    const failed = await app.request(
      '/api/org-feed/invalidate',
      { method: 'POST', headers: { Authorization: 'Bearer tok' } },
      env,
    )
    expect(failed.status).toBe(503)
  })
})
