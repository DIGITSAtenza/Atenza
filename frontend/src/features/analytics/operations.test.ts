import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import { loadAttendanceAnalytics } from './operations'

const sampleData = {
  events: [{ event_id: 'EVT-1', event_name: 'Assembly', event_date: '2026-08-20', scans: 10, present: 8, late: 2 }],
  sections: [{ section: 'BSIT 2A', cnt: 10, present: 8 }],
  daily: [{ d: '2026-08-20', cnt: 10 }],
  sessions: [{ session_type: 'am_in', cnt: 10, present: 8, late: 2 }],
  personal: null,
  is_officer: true,
}

describe('analytics operations', () => {
  it('filters active/upcoming events by org_id and degrades gracefully if the secondary query fails', async () => {
    const eq = vi.fn().mockReturnThis()
    const query = {
      select: vi.fn().mockReturnThis(),
      eq,
      in: vi.fn().mockReturnThis(),
      returns: vi.fn().mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } }),
    }
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: sampleData, error: null }),
      from: vi.fn(() => query),
    } as unknown as SupabaseClient

    const result = await loadAttendanceAnalytics(42, true, client)
    expect(eq).toHaveBeenCalledWith('org_id', 42)
    expect(result).toEqual({
      ok: true,
      data: sampleData,
      sessionEvents: null,
      sessionsUnavailable: true,
    })
  })

  it('skips the secondary events query for non-officers and classifies RPC errors', async () => {
    const from = vi.fn()
    const client = {
      rpc: vi.fn()
        .mockResolvedValueOnce({ data: { ...sampleData, is_officer: false, events: [], sections: [], daily: [], sessions: [], personal: { total: 2, present: 2 } }, error: null })
        .mockResolvedValueOnce({ data: null, error: { message: 'Representatives only have scanner access' } }),
      from,
    } as unknown as SupabaseClient

    const studentRes = await loadAttendanceAnalytics(1, false, client)
    expect(from).not.toHaveBeenCalled()
    expect(studentRes.ok).toBe(true)

    const repRes = await loadAttendanceAnalytics(1, false, client)
    expect(repRes).toEqual({
      ok: false,
      kind: 'representative',
      message: 'Representatives only have scanner access.',
    })
  })
})
