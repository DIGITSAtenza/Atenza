import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import {
  loadArchivedEvents,
  loadManagementCenterData,
  loadTodayAttendanceCount,
} from './operations'

describe('management operations', () => {
  it('filters today attendance count strictly by org_id and attendance_date and handles failures', async () => {
    const eqCalls: [string, unknown][] = []
    const okQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn((col: string, val: unknown) => {
        eqCalls.push([col, val])
        return eqCalls.length === 2 ? Promise.resolve({ count: 14, error: null }) : okQuery
      }),
    }
    const okClient = { from: vi.fn(() => okQuery) } as unknown as SupabaseClient

    const ok = await loadTodayAttendanceCount(7, '2026-08-20', okClient)
    expect(eqCalls).toEqual([
      ['org_id', 7],
      ['attendance_date', '2026-08-20'],
    ])
    expect(ok).toEqual({ count: 14, error: null })

    const errQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
    }
    const errClient = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: async () => ({ count: null, error: { message: 'boom' } }),
          }),
        }),
      })),
    } as unknown as SupabaseClient
    void errQuery

    const failed = await loadTodayAttendanceCount(7, '2026-08-20', errClient)
    expect(failed.count).toBeNull()
    expect(failed.error).toContain('attendance count')
  })

  it('isolates today-count and export-history errors from upcoming events', async () => {
    const snapshot = await loadManagementCenterData(3, {
      loadEvents: vi.fn(async () => ({
        data: [
          {
            id: 1,
            event_id: 'EVT-1',
            event_name: 'Assembly',
            event_date: '2026-08-20',
            venue: 'Gym',
            status: 'active',
            has_am_session: 1,
            has_pm_session: 0,
            am_timein_start: null,
            pm_timein_start: null,
            verify_identity: false,
          },
        ],
        error: null,
      })),
      loadToday: vi.fn(async () => ({ count: null, error: 'Count unavailable' })),
      loadReports: vi.fn(async () => ({ data: [], error: { message: 'db down' } })),
    })

    expect(snapshot.events).toHaveLength(1)
    expect(snapshot.eventsError).toBeNull()
    expect(snapshot.todayAttendance).toBeNull()
    expect(snapshot.todayError).toBe('Count unavailable')
    expect(snapshot.reportsError).toContain('export history')
    expect(snapshot.moreHistory).toBe(false)
  })

  it('loads archived events scoped by org_id and maps failures to a friendly message', async () => {
    const eq = vi.fn().mockReturnThis()
    const query = {
      select: vi.fn().mockReturnThis(),
      eq,
      in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      returns: vi.fn()
        .mockResolvedValueOnce({
          data: [{ event_id: 'EVT-OLD', event_name: 'Old', event_date: '2026-07-01', venue: null, status: 'completed', has_am_session: 1, has_pm_session: 0 }],
          error: null,
        })
        .mockResolvedValueOnce({ data: null, error: { message: 'raw pg error' } }),
    }
    const client = { from: vi.fn(() => query) } as unknown as SupabaseClient

    const ok = await loadArchivedEvents(5, client)
    expect(eq).toHaveBeenCalledWith('org_id', 5)
    expect(ok.error).toBeNull()
    expect(ok.events).toHaveLength(1)

    const bad = await loadArchivedEvents(5, client)
    expect(bad.events).toEqual([])
    expect(bad.error).toBe('Could not load archived events. Please try again.')
  })
})
