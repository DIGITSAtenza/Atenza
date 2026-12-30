// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { StudentEvent } from '../../lib/studentEvents'
import type { UserProfile } from '../../lib/types'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import { useStudentId } from './useStudentId'
import type { QrPreparationState } from './model'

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

function makeEvent(id: number, event_id: string, event_date: string, status = 'active'): StudentEvent {
  return {
    id,
    org_id: 1,
    event_id,
    event_name: `Event ${id}`,
    event_date,
    status,
    description: null,
    venue: 'Hall',
    has_am_session: 1,
    has_pm_session: 0,
    am_timein_start: null,
    am_timein_cutoff: null,
    pm_timein_start: null,
    pm_timein_cutoff: null,
  }
}

describe('useStudentId', () => {
  it('auto-selects today, ignores stale QR responses, bypasses cache on retry, and guards duplicate downloads', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const today = '2026-08-20'
    const evt1 = makeEvent(1, 'EVT-1', today, 'active')
    const evt2 = makeEvent(2, 'EVT-2', '2026-08-21', 'upcoming')

    const loadEvents = vi.fn(async () => ({ data: [evt1, evt2], error: null }))

    type QrOutcome = Exclude<QrPreparationState, { status: 'idle' } | { status: 'loading' }>
    const resolvers = new Map<string, (value: QrOutcome) => void>()
    const prepareQr = vi.fn(
      (_p: UserProfile, eventId: string) =>
        new Promise<QrOutcome>((resolve) => {
          resolvers.set(eventId, resolve)
        }),
    )

    let resolveDownload: ((value: { ok: boolean; message: string }) => void) | null = null
    const downloadQr = vi.fn(
      () => new Promise<{ ok: boolean; message: string }>((resolve) => {
        resolveDownload = resolve
      }),
    )

    let currentRequested: string | null = null
    let latest!: ReturnType<typeof useStudentId>
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    function Harness({ requested }: { requested: string | null }) {
      latest = useStudentId(
        profile,
        requested,
        (next) => {
          currentRequested = next || null
        },
        { loadEvents, prepareQr, downloadQr, today: () => today },
      )
      return null
    }

    await act(async () => {
      root.render(<Harness requested={currentRequested} />)
    })

    // Auto-selects today's single active event and starts preparing EVT-1.
    expect(latest.selectedEventId).toBe('EVT-1')
    expect(latest.qrState.status).toBe('loading')

    // Switch to EVT-2 before EVT-1 resolves; then resolve EVT-1 late -> must be ignored!
    await act(async () => {
      latest.selectEvent('EVT-2')
      root.render(<Harness requested={currentRequested} />)
    })
    expect(latest.selectedEventId).toBe('EVT-2')

    await act(async () => {
      resolvers.get('EVT-1')?.({ status: 'ready', code: { event: evt1, src: 'STALE' } })
    })
    expect(latest.qrState.status).toBe('loading')

    await act(async () => {
      resolvers.get('EVT-2')?.({ status: 'ready', code: { event: evt2, src: 'FRESH-2' } })
    })
    expect(latest.qrState).toEqual({
      status: 'ready',
      code: { event: evt2, src: 'FRESH-2' },
    })

    // Enlarge modal opens for EVT-2 and auto-closes if selection changes.
    await act(async () => {
      latest.openEnlarged()
    })
    expect(latest.enlarged).toBe(true)

    // Guard duplicate offline downloads.
    let firstDl: Promise<boolean> = Promise.resolve(false)
    let secondDl: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      firstDl = latest.saveOffline()
      secondDl = latest.saveOffline()
    })
    expect(downloadQr).toHaveBeenCalledTimes(1)
    expect(await secondDl).toBe(false)

    await act(async () => {
      resolveDownload?.({ ok: true, message: 'QR card saved for offline use.' })
      expect(await firstDl).toBe(true)
    })
    expect(latest.downloadState).toEqual({ status: 'saved', message: 'QR card saved for offline use.' })

    // Explicit event-list retry requests fresh=true.
    await act(async () => {
      latest.retryEvents()
    })
    expect(loadEvents).toHaveBeenLastCalledWith(profile, { fresh: true })

    await act(async () => {
      root.unmount()
    })
    host.remove()
  })
})
