// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import type { AnalyticsResult } from './model'
import { useAttendanceAnalytics } from './useAttendanceAnalytics'
import type { UseAttendanceAnalyticsParams } from './useAttendanceAnalytics'

describe('useAttendanceAnalytics', () => {
  it('resets immediately on org switch, ignores stale responses, and skips loading for representatives', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

    const resolvers = new Map<number, (result: AnalyticsResult) => void>()
    const loader = vi.fn(
      (orgId: number) =>
        new Promise<AnalyticsResult>((resolve) => {
          resolvers.set(orgId, resolve)
        }),
    )

    let latest!: ReturnType<typeof useAttendanceAnalytics>
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    function Harness({ params }: { params: UseAttendanceAnalyticsParams }) {
      latest = useAttendanceAnalytics(params, loader)
      return null
    }

    await act(async () => {
      root.render(<Harness params={{ orgId: 1, actorId: 5, canReport: true, representative: false }} />)
    })
    expect(latest.loading).toBe(true)
    expect(loader).toHaveBeenCalledWith(1, true, expect.anything())

    // Switch to org 2 before org 1 resolves; late org 1 response must be ignored.
    await act(async () => {
      root.render(<Harness params={{ orgId: 2, actorId: 5, canReport: true, representative: false }} />)
    })
    expect(latest.loading).toBe(true)

    await act(async () => {
      resolvers.get(1)?.({
        ok: true,
        data: { events: [], sections: [], daily: [], sessions: [], personal: null, is_officer: true },
        sessionEvents: [],
        sessionsUnavailable: false,
      })
    })
    expect(latest.loading).toBe(true)
    expect(latest.result).toBeNull()

    await act(async () => {
      resolvers.get(2)?.({
        ok: true,
        data: {
          events: [{ event_id: 'EVT-ORG2', event_name: 'Org 2', event_date: '2026-08-20', scans: 3, present: 3, late: 0 }],
          sections: [],
          daily: [],
          sessions: [],
          personal: null,
          is_officer: true,
        },
        sessionEvents: [],
        sessionsUnavailable: false,
      })
    })
    expect(latest.loading).toBe(false)
    expect(latest.result?.ok && latest.result.data.events[0]?.event_id).toBe('EVT-ORG2')

    // Representative does not trigger loader.
    const callsBeforeRep = loader.mock.calls.length
    await act(async () => {
      root.render(<Harness params={{ orgId: 2, actorId: 5, canReport: false, representative: true }} />)
    })
    expect(loader).toHaveBeenCalledTimes(callsBeforeRep)
    expect(latest.loading).toBe(false)
    expect(latest.result).toMatchObject({ ok: false, kind: 'representative' })

    await act(async () => {
      root.unmount()
    })
    host.remove()
  })
})
