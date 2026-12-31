import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, MAX_SCAN_BATCH_SIZE } from '../src/index'
import type { Env } from '../src/env'

const env: Env = {
  ALLOWED_ORIGINS: 'https://digits-attendance.pages.dev',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
}

const app = createApp()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function stubFetchQueue(responses: (Response | (() => Response))[]) {
  return vi.fn(async (..._args: unknown[]) => {
    const next = responses.shift()
    if (!next) {
      throw new Error('Unexpected fetch call')
    }
    return typeof next === 'function' ? next() : next
  })
}

const authorized = { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }

const validScan = {
  qr_data: JSON.stringify({ studentId: '1234567', eventId: 'EVT-1', name: 'Doe, Jane' }),
  event_id: 'EVT-1',
  session_type: 'am_in',
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('public routes', () => {
  it('serves a health check', async () => {
    const response = await app.request('/health', undefined, env)
    expect(response.status).toBe(200)
    const body = await response.json<{ ok: boolean }>()
    expect(body.ok).toBe(true)
  })

  it('serves assetlinks payload only when configured', async () => {
    const empty = await app.request('/.well-known/assetlinks.json', undefined, env)
    expect(await empty.json()).toEqual([])

    const configured = await app.request(
      '/.well-known/assetlinks.json',
      undefined,
      { ...env, ANDROID_SHA256_CERT_FINGERPRINT: 'AA:BB' },
    )
    const body = await configured.json<{ target: { sha256_cert_fingerprints: string[] } }[]>()
    expect(body[0]?.target.sha256_cert_fingerprints).toEqual(['AA:BB'])
  })

  it('answers CORS preflight for allowed origins only', async () => {
    const allowed = await app.request('/api/scan-qr', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://digits-attendance.pages.dev',
        'Access-Control-Request-Method': 'POST',
      },
    }, env)
    expect(allowed.status).toBe(204)
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://digits-attendance.pages.dev')

    const denied = await app.request('/api/scan-qr', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://unrelated.pages.dev',
        'Access-Control-Request-Method': 'POST',
      },
    }, env)
    expect(denied.headers.get('access-control-allow-origin')).toBeNull()
  })
})

describe('scan routes', () => {
  it('rejects requests without a bearer token', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await app.request('/api/scan-qr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validScan),
    }, env)

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('records a scan through record_scan', async () => {
    const fetchMock = stubFetchQueue([
      jsonResponse({ id: 'auth-1', email: 'officer@digits.edu.ph' }),
      jsonResponse({
        status: 'ok',
        student_name: 'Doe, Jane',
        section: 'A',
        session_type: 'am_in',
        attendance_status: 'Present',
      }),
    ])
    vi.stubGlobal('fetch', fetchMock)

    const response = await app.request('/api/scan-qr', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify(validScan),
    }, env)

    expect(response.status).toBe(200)
    const body = await response.json<{ success: boolean; status: string }>()
    expect(body.success).toBe(true)
    expect(body.status).toBe('Present')

    const urls = fetchMock.mock.calls.map((args) => String(args[0]))
    expect(urls.some((url) => url.endsWith('/auth/v1/user'))).toBe(true)
    expect(urls.some((url) => url.includes('/rest/v1/rpc/record_scan'))).toBe(true)
  })

  it('reports duplicate scans as 409', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetchQueue([
        jsonResponse({ id: 'auth-1' }),
        jsonResponse({ message: 'Already scanned for am_in' }, 400),
      ]),
    )

    const response = await app.request('/api/scan-qr', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify(validScan),
    }, env)

    expect(response.status).toBe(409)
    const body = await response.json<{ already_scanned: boolean }>()
    expect(body.already_scanned).toBe(true)
  })

  it('replays a batch and separates duplicates from failures', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetchQueue([
        jsonResponse({ id: 'auth-1' }),
        jsonResponse({ student_name: 'Doe, Jane', session_type: 'am_in', attendance_status: 'Present' }),
        jsonResponse({ message: 'Already scanned for am_in' }, 400),
        jsonResponse({ message: 'Event closed' }, 400),
      ]),
    )

    const response = await app.request('/api/scan-qr/batch', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        scans: [
          validScan,
          { ...validScan, qr_data: JSON.stringify({ studentId: '7654321', eventId: 'EVT-1' }) },
          { ...validScan, qr_data: JSON.stringify({ studentId: '1111111', eventId: 'EVT-1' }) },
        ],
      }),
    }, env)

    expect(response.status).toBe(200)
    const body = await response.json<{
      synced: number
      failed: number
      synced_indexes: number[]
      already_scanned_indexes: number[]
    }>()
    expect(body.synced).toBe(1)
    expect(body.synced_indexes).toEqual([0])
    expect(body.already_scanned_indexes).toEqual([1])
    expect(body.failed).toBe(1)
  })

  it('accepts up to MAX_SCAN_BATCH_SIZE scans and rejects oversized batches before calling record_scan', async () => {
    const okResponses = [
      jsonResponse({ id: 'auth-1' }),
      ...Array.from({ length: MAX_SCAN_BATCH_SIZE }, () =>
        jsonResponse({ student_name: 'Doe, Jane', session_type: 'am_in', attendance_status: 'Present' }),
      ),
    ]
    const okFetch = stubFetchQueue(okResponses)
    vi.stubGlobal('fetch', okFetch)

    const atLimitScans = Array.from({ length: MAX_SCAN_BATCH_SIZE }, (_, i) => ({
      ...validScan,
      qr_data: JSON.stringify({ studentId: String(1_000_000 + i), eventId: 'EVT-1' }),
    }))
    const atLimit = await app.request('/api/scan-qr/batch', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({ scans: atLimitScans }),
    }, env)
    expect(atLimit.status).toBe(200)
    const atLimitBody = await atLimit.json<{ synced: number; failed: number }>()
    expect(atLimitBody.synced).toBe(MAX_SCAN_BATCH_SIZE)
    expect(atLimitBody.failed).toBe(0)
    expect(okFetch).toHaveBeenCalledTimes(1 + MAX_SCAN_BATCH_SIZE)

    const overFetch = stubFetchQueue([jsonResponse({ id: 'auth-1' })])
    vi.stubGlobal('fetch', overFetch)
    const overLimit = await app.request('/api/scan-qr/batch', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({ scans: [...atLimitScans, validScan] }),
    }, env)
    expect(overLimit.status).toBe(400)
    expect(await overLimit.json()).toEqual({
      error: `At most ${MAX_SCAN_BATCH_SIZE} scans per batch`,
      max_batch_size: MAX_SCAN_BATCH_SIZE,
    })
    expect(overFetch).toHaveBeenCalledTimes(1)
  })
})

describe('admin deletion', () => {
  it('deletes the profile and its auth identity', async () => {
    const fetchMock = stubFetchQueue([
      jsonResponse({ id: 'auth-1', email: 'admin@digits.edu.ph' }),
      jsonResponse(true),
      jsonResponse([{ auth_user_id: 'target-auth-id', student_id: '1234567' }]),
      jsonResponse(true),
      new Response(null, { status: 204 }),
    ])
    vi.stubGlobal('fetch', fetchMock)

    const response = await app.request('/api/admin/users/42/delete', {
      method: 'POST',
      headers: authorized,
    }, env)

    expect(response.status).toBe(200)
    const body = await response.json<{ ok: boolean; authDeleted: boolean }>()
    expect(body.ok).toBe(true)
    expect(body.authDeleted).toBe(true)

    const urls = fetchMock.mock.calls.map((args) => String(args[0]))
    expect(urls.some((url) => url.endsWith('/auth/v1/admin/users/target-auth-id'))).toBe(true)

    const lookupCall = fetchMock.mock.calls.find((args) =>
      String(args[0]).includes('/rest/v1/users?id=eq.42&select=auth_user_id,student_id'),
    )
    expect(lookupCall).toBeDefined()
    const lookupHeaders = new Headers(lookupCall?.[1] && typeof lookupCall[1] === 'object' ? (lookupCall[1] as RequestInit).headers : undefined)
    expect(lookupHeaders.get('authorization')).toBe('Bearer test-token')
    expect(lookupHeaders.get('apikey')).toBe('anon-key')
  })

  it('refuses non-admin callers', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetchQueue([jsonResponse({ id: 'auth-1' }), jsonResponse(false)]),
    )

    const response = await app.request('/api/admin/users/42/delete', {
      method: 'POST',
      headers: authorized,
    }, env)

    expect(response.status).toBe(403)
  })

  it('returns 404 when the profile is hidden or missing under caller RLS', async () => {
    const fetchMock = stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse(true),
      jsonResponse([]),
    ])
    vi.stubGlobal('fetch', fetchMock)

    const response = await app.request('/api/admin/users/42/delete', {
      method: 'POST',
      headers: authorized,
    }, env)

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'User not found' })
    const urls = fetchMock.mock.calls.map((args) => String(args[0]))
    expect(urls.some((url) => url.includes('delete_user_local'))).toBe(false)
    expect(urls.some((url) => url.includes('/auth/v1/admin/users/'))).toBe(false)
  })
})

describe('auth, scan extensions, body limits, and super-admin provisioning', () => {
  it('returns the current user and admin flag on GET /api/me', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetchQueue([
        jsonResponse({ id: 'auth-1', email: 'admin@digits.edu.ph' }),
        jsonResponse(true),
      ]),
    )

    const response = await app.request('/api/me', { headers: authorized }, env)
    expect(response.status).toBe(200)
    const body = await response.json<{ user: { id: string }; isAdmin: boolean }>()
    expect(body.user.id).toBe('auth-1')
    expect(body.isAdmin).toBe(true)
  })

  it('forwards optional scan reconciliation fields and maps AT423 to 423', async () => {
    const clientScanId = '11111111-1111-4111-8111-111111111111'
    const fetchMock = stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse({
        client_scan_id: clientScanId,
        status: 'synced',
        student_name: 'Doe, Jane',
        section: 'BSIT 2A',
        session_type: 'am_in',
        attendance_status: 'Present',
      }),
      jsonResponse({ id: 'auth-1' }),
      jsonResponse({ code: 'AT423', message: 'Station locked' }, 400),
    ])
    vi.stubGlobal('fetch', fetchMock)

    const ok = await app.request('/api/scan-qr', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        ...validScan,
        client_scan_id: clientScanId,
        org_id: 1,
        scanned_by: 7,
        note: { identity_confirmed: true, manual_reason: 'Checked physical ID' },
      }),
    }, env)
    expect(ok.status).toBe(200)
    const rpcCall = fetchMock.mock.calls.find((args) =>
      String(args[0]).includes('/rest/v1/rpc/record_scan'),
    )
    const init = rpcCall?.[1]
    if (!init || typeof init !== 'object' || !('body' in init) || typeof init.body !== 'string') {
      throw new Error('Expected a JSON scan request')
    }
    const sent: unknown = JSON.parse(init.body)
    expect(sent).toMatchObject({
      p_client_scan_id: clientScanId,
      p_org_id: 1,
      p_scanned_by: 7,
      p_note: JSON.stringify({ identity_confirmed: true, manual_reason: 'Checked physical ID' }),
    })

    const locked = await app.request('/api/scan-qr', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify(validScan),
    }, env)
    expect(locked.status).toBe(423)
  })

  it('rejects oversized bodies even without Content-Length', async () => {
    vi.stubGlobal('fetch', stubFetchQueue([jsonResponse({ id: 'auth-1' })]))

    const big = JSON.stringify({ padding: 'x'.repeat(270 * 1024) })
    const response = await app.request('/api/scan-qr', {
      method: 'POST',
      headers: authorized,
      body: big,
    }, env)
    expect(response.status).toBe(413)
  })

  it('provisions org admins with validation, reconciliation and idempotent retry', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetchQueue([
        jsonResponse({ id: 'auth-super' }),
        jsonResponse(false),
      ]),
    )
    const forbidden = await app.request('/api/super-admin/orgs/2/admins', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({ first_name: 'Ada', last_name: 'Lovelace', password: 'password123' }),
    }, env)
    expect(forbidden.status).toBe(403)

    vi.stubGlobal(
      'fetch',
      stubFetchQueue([
        jsonResponse({ id: 'auth-super' }),
        jsonResponse(true),
      ]),
    )
    const weakPw = await app.request('/api/super-admin/orgs/2/admins', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({ first_name: 'Ada', last_name: 'Lovelace', password: 'short' }),
    }, env)
    expect(weakPw.status).toBe(400)

    vi.stubGlobal(
      'fetch',
      stubFetchQueue([
        jsonResponse({ id: 'auth-super' }),
        jsonResponse(true),
      ]),
    )
    const badEmail = await app.request('/api/super-admin/orgs/2/admins', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        first_name: 'Ada',
        last_name: 'Lovelace',
        password: 'password123',
        email: 'not-an-email',
      }),
    }, env)
    expect(badEmail.status).toBe(400)

    const request = '00000000-0000-4000-8000-000000000123'
    const send = () => app.request('/api/super-admin/orgs/2/admins', {
      method:'POST',headers:authorized,
      body:JSON.stringify({request,first_name:'Ada',last_name:'Lovelace',password:'password123'}),
    },env)
    const pending = {student_id:'ADMIN003',email:'admin003@digits.edu.ph',user_id:null}
    const completed = {...pending,user_id:55}
    const auth = () => [jsonResponse({id:'auth-super'}),jsonResponse(true)]
    const first = stubFetchQueue([...auth(),jsonResponse(pending),jsonResponse({message:'lost response'},502),jsonResponse(completed)])
    vi.stubGlobal('fetch',first)
    const created = await send()
    expect(created.status).toBe(200)
    expect(await created.json()).toEqual({...completed,ok:true})
    expect(JSON.stringify(first.mock.calls[2])).not.toContain('password123')
    expect(JSON.stringify(first.mock.calls[3])).toContain('atenza_admin_request')
    const retry = stubFetchQueue([...auth(),jsonResponse(completed)])
    vi.stubGlobal('fetch',retry)
    expect((await send()).status).toBe(200)
    expect(retry).toHaveBeenCalledTimes(3)
    for (const [code, message] of [['email_exists', 'Email already registered'], ['weak_password', 'stronger password']]) {
      vi.stubGlobal('fetch', stubFetchQueue([...auth(), jsonResponse(pending),
        jsonResponse({ error_code: code, msg: 'private error' }, 422), jsonResponse(pending)]))
      const response = await send()
      expect(response.status).toBe(409)
      expect(await response.text()).toContain(message)
    }
    vi.stubGlobal('fetch',stubFetchQueue([...auth(),jsonResponse(pending),jsonResponse({message:'failed'},400),jsonResponse(pending)]))
    expect((await send()).status).toBe(409)
  })
})
