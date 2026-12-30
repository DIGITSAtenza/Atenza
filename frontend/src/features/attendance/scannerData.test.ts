import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import type { AttendanceEvent } from '../../lib/types'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import { loadRecentScans, loadScannerEvents } from './scannerData'

function makeEvent(i: number, event_id = `EVT-${i}`): AttendanceEvent {
  return {
    id: i,
    event_id,
    event_name: `Event ${i}`,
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

describe('scannerData', () => {
  it('fetches open org events and looks up a saved event outside the top 50', async () => {
    const fifty = Array.from({ length: 50 }, (_, i) => makeEvent(i + 1))
    const older = makeEvent(99, 'EVT-SAVED')
    let calls = 0
    const client = {
      from: vi.fn(() => {
        calls += 1
        if (calls === 1) {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            not: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            returns: vi.fn().mockResolvedValue({ data: fifty, error: null }),
          }
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          not: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: older, error: null }),
        }
      }),
    } as unknown as SupabaseClient

    const result = await loadScannerEvents(1, 'EVT-SAVED', client)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.events).toHaveLength(51)
      expect(result.selected?.event_id).toBe('EVT-SAVED')
      expect(result.missingSelected).toBe(false)
    }
  })

  it('flags missing saved events and scopes recent scans to scanned_by for non-admins', async () => {
    const missingClient = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        not: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        returns: vi.fn().mockResolvedValue({ data: [makeEvent(1)], error: null }),
      })),
    } as unknown as SupabaseClient

    const res = await loadScannerEvents(1, 'EVT-CLOSED', missingClient)
    expect(res.ok && res.missingSelected).toBe(true)

    const eqCalls: [string, unknown][] = []
    const scanQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn((col: string, val: unknown) => {
        eqCalls.push([col, val])
        return scanQuery
      }),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      returns: vi.fn().mockResolvedValue({ data: [], error: null }),
    }
    const scanClient = { from: vi.fn(() => scanQuery) } as unknown as SupabaseClient

    const nonAdmin = await loadRecentScans(2, 'EVT-1', 42, false, scanClient)
    expect(nonAdmin).toEqual({ ok: true, rows: [] })
    expect(eqCalls).toContainEqual(['scanned_by', 42])

    eqCalls.length = 0
    const admin = await loadRecentScans(2, 'EVT-1', 42, true, scanClient)
    expect(admin).toEqual({ ok: true, rows: [] })
    expect(eqCalls.some(([col]) => col === 'scanned_by')).toBe(false)
  })
})
