// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import type { SavedReport } from '../reporting/history'
import type { ArchiveSnapshot, ManagementSnapshot } from './operations'
import { useEventArchive } from './useEventArchive'
import { useManagementCenter } from './useManagementCenter'

function makeReport(id: number): SavedReport {
  return {
    id,
    filename: `report-${id}.csv`,
    event_id: 'EVT-1',
    report_kind: 'event',
    report_format: 'csv',
    record_count: 10,
    created_at: '2026-08-20T08:00:00Z',
  }
}

describe('management hooks', () => {
  it('guards export pagination against duplicate clicks and ignores stale responses on org switch', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

    const initialReports = Array.from({ length: 10 }, (_, i) => makeReport(20 - i))
    const centerResolvers = new Map<number, (snap: ManagementSnapshot) => void>()
    const loadCenter = vi.fn(
      (orgId: number) =>
        new Promise<ManagementSnapshot>((resolve) => {
          centerResolvers.set(orgId, resolve)
        }),
    )

    let resolveOlder: ((res: { data: SavedReport[]; error: null }) => void) | null = null
    const loadReportsPage = vi.fn(
      () =>
        new Promise<{ data: SavedReport[]; error: null }>((resolve) => {
          resolveOlder = resolve
        }),
    )

    let latest!: ReturnType<typeof useManagementCenter>
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    function Harness({ orgId }: { orgId: number }) {
      latest = useManagementCenter(orgId, 1, true, {
        loadCenter,
        loadReportsPage,
        today: () => '2026-08-20',
      })
      return null
    }

    await act(async () => {
      root.render(<Harness orgId={1} />)
    })
    await act(async () => {
      centerResolvers.get(1)?.({
        events: [],
        eventsError: null,
        todayAttendance: 5,
        todayError: null,
        savedReports: initialReports,
        reportsError: null,
        moreHistory: true,
      })
    })
    expect(latest.savedReports).toHaveLength(10)
    expect(latest.moreHistory).toBe(true)

    // Guard duplicate pagination clicks.
    let p1: Promise<boolean> = Promise.resolve(false)
    let p2: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      p1 = latest.loadOlderReports()
      p2 = latest.loadOlderReports()
    })
    expect(loadReportsPage).toHaveBeenCalledTimes(1)
    expect(await p2).toBe(false)

    await act(async () => {
      resolveOlder?.({ data: [makeReport(10), makeReport(9)], error: null })
      expect(await p1).toBe(true)
    })
    expect(latest.savedReports).toHaveLength(12)
    expect(latest.moreHistory).toBe(false)

    // Switch org before new org resolves; state must reset immediately.
    await act(async () => {
      root.render(<Harness orgId={2} />)
    })
    expect(latest.loading).toBe(true)
    expect(latest.savedReports).toEqual([])
    expect(latest.todayAttendance).toBeNull()

    await act(async () => {
      root.unmount()
    })
    host.remove()
  })

  it('tracks conflicts and ignores stale archive responses across org switches', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

    const resolvers = new Map<number, (snap: ArchiveSnapshot) => void>()
    const loader = vi.fn(
      (orgId: number) =>
        new Promise<ArchiveSnapshot>((resolve) => {
          resolvers.set(orgId, resolve)
        }),
    )

    let latest!: ReturnType<typeof useEventArchive>
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    function Harness({ orgId }: { orgId: number }) {
      latest = useEventArchive(orgId, 1, loader)
      return null
    }

    await act(async () => {
      root.render(<Harness orgId={1} />)
    })
    await act(async () => {
      root.render(<Harness orgId={2} />)
    })

    // Late org 1 response must be ignored.
    await act(async () => {
      resolvers.get(1)?.({
        events: [{ event_id: 'EVT-ORG1', event_name: 'Org 1', event_date: '2026-08-01', venue: null, status: 'completed', has_am_session: 1, has_pm_session: 0 }],
        error: null,
      })
    })
    expect(latest.loading).toBe(true)
    expect(latest.events).toEqual([])

    await act(async () => {
      resolvers.get(2)?.({
        events: [{ event_id: 'EVT-ORG2', event_name: 'Org 2', event_date: '2026-08-02', venue: null, status: 'cancelled', has_am_session: 0, has_pm_session: 1 }],
        error: null,
      })
    })
    expect(latest.loading).toBe(false)
    expect(latest.events.map((e) => e.event_id)).toEqual(['EVT-ORG2'])

    await act(async () => {
      root.unmount()
    })
    host.remove()
  })
})
