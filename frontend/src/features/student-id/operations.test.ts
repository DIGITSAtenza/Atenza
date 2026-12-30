import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { parseQrPayload } from '../../lib/qr'
import type { StudentEvent } from '../../lib/studentEvents'
import type { UserProfile } from '../../lib/types'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import { prepareAttendanceQr } from './operations'

const profile: UserProfile = {
  id: 7,
  org_id: 1,
  student_id: '2026007',
  first_name: 'Ada',
  last_name: 'Lovelace',
  middle_initial: null,
  section: 'BSIT 2A',
  year_level: '2nd',
  gender: 'F',
  date_of_birth: null,
  email: 'ada@digits.edu.ph',
  contact: null,
  photo: null,
  password_hash: null,
  is_active: 1,
  is_verified: 1,
  is_admin: 0,
  is_super_admin: false,
  email_verification_token: null,
  email_verified_at: null,
  auth_user_id: 'uid-7',
  created_at: null,
  updated_at: null,
}

function makeEvent(overrides: Partial<StudentEvent> = {}): StudentEvent {
  return {
    id: 10,
    org_id: 1,
    event_id: 'EVT-20260820-001',
    event_name: 'General Assembly',
    event_date: '2026-08-20',
    status: 'active',
    description: null,
    venue: 'Auditorium',
    has_am_session: 1,
    has_pm_session: 1,
    am_timein_start: null,
    am_timein_cutoff: null,
    pm_timein_start: null,
    pm_timein_cutoff: null,
    ...overrides,
  }
}

function mockClient(response: { data: StudentEvent | null; error: { message: string } | null }) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(response),
  }
  return {
    from: vi.fn(() => query),
  } as unknown as SupabaseClient
}

describe('student-id operations', () => {
  const today = '2026-08-20'

  it('fetches live org-scoped event details and prepares a scanner-compatible QR payload', async () => {
    const event = makeEvent()
    const client = mockClient({ data: event, error: null })
    let encoded = ''
    const renderQr = vi.fn(async (text: string) => {
      encoded = text
      return 'data:image/png;base64,QR'
    })

    const result = await prepareAttendanceQr(profile, event.event_id, { client, today, renderQr })
    expect(result).toEqual({
      status: 'ready',
      code: { event, src: 'data:image/png;base64,QR' },
    })

    const parsed = parseQrPayload(encoded)
    expect(parsed).toMatchObject({
      studentId: '2026007',
      name: 'Lovelace, Ada',
      section: 'BSIT 2A',
      eventId: 'EVT-20260820-001',
      eventName: 'General Assembly',
    })
  })

  it('distinguishes not-found, cross-org, ineligible, network-error, and render-error', async () => {
    const missing = await prepareAttendanceQr(profile, 'EVT-MISSING', {
      client: mockClient({ data: null, error: null }),
      today,
    })
    expect(missing).toMatchObject({ status: 'error', kind: 'not-found', retryable: false })

    const otherOrg = await prepareAttendanceQr(profile, 'EVT-OTHER', {
      client: mockClient({ data: makeEvent({ org_id: 2 }), error: null }),
      today,
    })
    expect(otherOrg).toMatchObject({ status: 'error', kind: 'not-found', retryable: false })

    const cancelled = await prepareAttendanceQr(profile, 'EVT-CANCEL', {
      client: mockClient({ data: makeEvent({ status: 'cancelled' }), error: null }),
      today,
    })
    expect(cancelled).toMatchObject({ status: 'error', kind: 'ineligible', retryable: false })

    const network = await prepareAttendanceQr(profile, 'EVT-NET', {
      client: mockClient({ data: null, error: { message: 'Failed to fetch' } }),
      today,
    })
    expect(network).toMatchObject({ status: 'error', kind: 'network-error', retryable: true })

    const renderFail = await prepareAttendanceQr(profile, 'EVT-RENDER', {
      client: mockClient({ data: makeEvent(), error: null }),
      today,
      renderQr: vi.fn().mockRejectedValue(new Error('canvas unavailable')),
    })
    expect(renderFail).toMatchObject({ status: 'error', kind: 'render-error', retryable: true })
  })
})
