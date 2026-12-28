import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/index'
import type { Env } from '../src/env'
import type { Book } from '../../shared/ledger'

const baseEnv: Env = {
  ALLOWED_ORIGINS: 'https://atenza-staging.pages.dev',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
}

const enabledEnv: Env = {
  ...baseEnv,
  FINANCE_ENABLED: 'true',
}

const app = createApp()
const authorized = { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }
const reqId = '11111111-1111-4111-8111-111111111111'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function stubFetchQueue(responses: Response[]) {
  return vi.fn(async () => {
    const next = responses.shift()
    if (!next) {
      throw new Error('Unexpected fetch call')
    }
    return next
  })
}

function sampleSnapshot(): Book & { actor: string } {
  return {
    actor: '9999004',
    revision: 'rev-1',
    periods: ['2026 first'],
    open: ['2026 first'],
    enrolled: [{ student: '9999001', period: '2026 first' }],
    people: [
      { id: '9999001', name: 'Ana Santos', section: 'BSIT 2A', year: '2nd Year', roles: [], admin: false },
      { id: '9999004', name: 'Leo Garcia', section: 'BSIT 2A', year: '2nd Year', roles: ['Treasurer'], admin: false },
    ],
    debts: [
      {
        id: 'D11',
        student: '9999001',
        title: 'Membership',
        kind: 'membership',
        period: '2026 first',
        campaign: 'C1',
        cents: 5000,
        date: '2026-10-01',
        legacy: false,
      },
    ],
    log: [],
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('POST /api/finance', () => {
  it('stays disabled without FINANCE_ENABLED or staging Supabase URL', async () => {
    vi.stubGlobal('fetch', stubFetchQueue([jsonResponse({ id: 'auth-1' })]))
    const res = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({ org: 1 }),
    }, baseEnv)
    expect(res.status).toBe(404)
  })

  it('returns the projected finance book on read and commits valid commands', async () => {
    const readBook = sampleSnapshot()
    const savedBook: Book & { actor: string } = {
      ...sampleSnapshot(),
      revision: 'rev-2',
      log: [
        {
          id: `${reqId}:1`,
          action: 'cash',
          actor: '9999004',
          at: '2026-12-28T00:00:00.000Z',
          student: '9999001',
          debt: '',
          cents: 5000,
          note: '',
          ref: '',
          parent: '',
          period: '',
          target: '',
          parts: [{ debt: 'D11', cents: 5000 }],
        },
      ],
    }

    vi.stubGlobal('fetch', stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse(readBook),
    ]))
    const readRes = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({ org: 1 }),
    }, enabledEnv)
    expect(readRes.status).toBe(200)
    const view = await readRes.json<{ revision: string }>()
    expect(view.revision).toBe('rev-1')

    vi.stubGlobal('fetch', stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse(readBook),
      jsonResponse(savedBook),
    ]))
    const writeRes = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        org: 1,
        request: reqId,
        revision: 'rev-1',
        commands: [{ action: 'cash', student: '9999001', cents: 5000 }],
      }),
    }, enabledEnv)
    expect(writeRes.status).toBe(200)
    const committed = await writeRes.json<{ revision: string; history: unknown[] }>()
    expect(committed.revision).toBe('rev-2')
    expect(committed.history).toHaveLength(1)

    vi.stubGlobal('fetch', stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse(savedBook),
    ]))
    const replayRes = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        org: 1,
        request: reqId,
        revision: 'rev-1',
        commands: [{ action: 'cash', student: '9999001', cents: 5000 }],
      }),
    }, enabledEnv)
    expect(replayRes.status).toBe(200)
  })

  it('validates request UUIDs and maps SupabaseError codes cleanly instead of 500', async () => {
    vi.stubGlobal('fetch', stubFetchQueue([jsonResponse({ id: 'auth-1' })]))
    const badUuid = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        org: 1,
        request: 'not-a-uuid',
        revision: 'rev-1',
        commands: [{ action: 'cash', student: '9999001', cents: 5000 }],
      }),
    }, enabledEnv)
    expect(badUuid.status).toBe(400)

    vi.stubGlobal('fetch', stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse({ code: 'PGRST116', message: 'The result contains 0 rows' }, 406),
    ]))
    const nonMember = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({ org: 1 }),
    }, enabledEnv)
    expect(nonMember.status).toBe(403)

    vi.stubGlobal('fetch', stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse(sampleSnapshot()),
      jsonResponse({ message: 'Ledger changed' }, 400),
    ]))
    const conflict = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        org: 1,
        request: reqId,
        revision: 'rev-1',
        commands: [{ action: 'cash', student: '9999001', cents: 5000 }],
      }),
    }, enabledEnv)
    expect(conflict.status).toBe(409)

    vi.stubGlobal('fetch', stubFetchQueue([
      jsonResponse({ id: 'auth-1' }),
      jsonResponse(sampleSnapshot()),
      jsonResponse({ message: 'Pending attendance review. Complete the review before release.' }, 400),
    ]))
    const reviewHold = await app.request('/api/finance', {
      method: 'POST',
      headers: authorized,
      body: JSON.stringify({
        org: 1,
        request: reqId,
        revision: 'rev-1',
        commands: [{ action: 'cash', student: '9999001', cents: 5000 }],
      }),
    }, enabledEnv)
    expect(reviewHold.status).toBe(409)
  })
})
