// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { AttendanceEvent } from '../../lib/types'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import type { EventDetailSnapshot } from './detail'
import { useEventDetail } from './useEventDetail'
import type { UseEventDetailParams } from './useEventDetail'

function makeEvent(event_id: string): AttendanceEvent {
  return {
    id: 1,
    event_id,
    event_name: `Event ${event_id}`,
    event_date: '2026-08-20',
    description: null,
    venue: 'Hall',
    has_am_session: 1,
    has_pm_session: 0,
    am_timein_start: null,
    am_timein_cutoff: null,
    am_timeout_start: null,
    am_timeout_cutoff: null,
    pm_timein_start: null,
    pm_timein_cutoff: null,
    pm_timeout_start: null,
    pm_timeout_cutoff: null,
    status: 'active',
    verify_identity: false,
    created_by: 1,
    created_at: null,
  }
}

function makeSnapshot(event_id: string): EventDetailSnapshot {
  return {
    event: makeEvent(event_id),
    eventStatus: 'found',
    eventError: null,
    records: [],
    recordsError: null,
    summaries: [],
    summariesError: null,
    roster: {},
    rosterWarning: null,
  }
}

describe('useEventDetail', () => {
  it('ignores stale loads, guards mode toggles, and confirms deletion before invalidating cache', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

    const loadResolvers = new Map<string, (snap: EventDetailSnapshot) => void>()
    const load = vi.fn(
      (params: { eventId: string }) =>
        new Promise<EventDetailSnapshot>((resolve) => {
          loadResolvers.set(params.eventId, resolve)
        }),
    )

    const setVerification = vi.fn(async () => ({ ok: true, error: null }))
    let resolveDelete: ((res: { ok: boolean; error: string | null }) => void) | null = null
    const deleteEvent = vi.fn(
      () => new Promise<{ ok: boolean; error: string | null }>((resolve) => {
        resolveDelete = resolve
      }),
    )
    const invalidateCache = vi.fn()
    const onDeleted = vi.fn()

    let latest!: ReturnType<typeof useEventDetail>
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    function Harness({ params }: { params: UseEventDetailParams }) {
      latest = useEventDetail(params, { load, setVerification, deleteEvent, invalidateCache })
      return null
    }

    const baseParams: UseEventDetailParams = {
      orgId: 1,
      eventId: 'EVT-1',
      actorId: 1,
      studentId: 'ADMIN001',
      officer: true,
      canEditStatus: true,
      summaryRevision: 0,
      onDeleted,
    }

    await act(async () => {
      root.render(<Harness params={baseParams} />)
    })
    expect(latest.loading).toBe(true)

    // Switch to EVT-2 before EVT-1 resolves; late EVT-1 response must be ignored.
    await act(async () => {
      root.render(<Harness params={{ ...baseParams, eventId: 'EVT-2' }} />)
    })
    await act(async () => {
      loadResolvers.get('EVT-1')?.(makeSnapshot('EVT-1'))
    })
    expect(latest.loading).toBe(true)

    await act(async () => {
      loadResolvers.get('EVT-2')?.(makeSnapshot('EVT-2'))
    })
    expect(latest.loading).toBe(false)
    expect(latest.snapshot?.event?.event_id).toBe('EVT-2')

    // Toggle verification mode updates local event and shows notice.
    await act(async () => {
      expect(await latest.changeVerificationMode(true)).toBe(true)
    })
    expect(latest.snapshot?.event?.verify_identity).toBe(true)
    expect(latest.actionNotice).toContain('Verification mode enabled')

    // Open delete modal and trigger duplicate confirm calls; only one RPC executes.
    await act(async () => {
      latest.openDeleteConfirm()
    })
    expect(latest.confirmDeleteOpen).toBe(true)

    let firstDel: Promise<boolean> = Promise.resolve(false)
    let secondDel: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      firstDel = latest.confirmDelete()
      secondDel = latest.confirmDelete()
    })
    expect(deleteEvent).toHaveBeenCalledTimes(1)
    expect(await secondDel).toBe(false)

    await act(async () => {
      resolveDelete?.({ ok: true, error: null })
      expect(await firstDel).toBe(true)
    })
    expect(latest.confirmDeleteOpen).toBe(false)
    expect(invalidateCache).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledTimes(1)

    await act(async () => {
      root.unmount()
    })
    host.remove()
  })
})
