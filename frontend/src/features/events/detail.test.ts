import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import {
  chunkStudentIds,
  deleteEventErrorMessage,
  deleteEventPermanently,
  loadEventDetail,
  summaryBadgeClass,
  updateEventVerification,
} from './detail'

describe('event detail helpers and operations', () => {
  it('deduplicates and chunks student IDs and translates deletion errors safely', () => {
    const ids = Array.from({ length: 105 }, (_, i) => `2026${String(i).padStart(3, '0')}`)
    const chunks = chunkStudentIds([...ids, '2026000', '  ', '2026001'], 100)
    expect(chunks).toHaveLength(2)
    expect(chunks[0]).toHaveLength(100)
    expect(chunks[1]).toHaveLength(5)

    expect(deleteEventErrorMessage('Cannot delete event with financial or sanction history')).toContain('financial or sanction history')
    expect(deleteEventErrorMessage('Admin access required')).toContain('permission')
    expect(deleteEventErrorMessage('Failed to fetch')).toContain('connection')
    expect(deleteEventErrorMessage('pg internal text')).toContain('Could not delete this event')

    expect(summaryBadgeClass('Present')).toBe('status-present')
    expect(summaryBadgeClass('unknown')).toBe('status-upcoming')
  })

  it('isolates partial scan/summary failures and enriches student rosters in org-scoped chunks', async () => {
    const event = {
      id: 1,
      event_id: 'EVT-1',
      event_name: 'Assembly',
      event_date: '2026-08-20',
      status: 'active',
      verify_identity: false,
      has_am_session: 1,
      has_pm_session: 0,
    }
    const summaries = Array.from({ length: 105 }, (_, i) => ({
      id: i + 1,
      student_id: `2026${String(i).padStart(3, '0')}`,
      event_id: 'EVT-1',
      overall_status: 'Present',
    }))

    let userChunkCalls = 0
    const client = {
      from: vi.fn((table: string) => {
        if (table === 'events') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: event, error: null }),
          }
        }
        if (table === 'attendance') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            returns: vi.fn().mockResolvedValue({ data: null, error: { message: 'timeout' } }),
          }
        }
        if (table === 'attendance_summary') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            returns: vi.fn().mockResolvedValue({ data: summaries, error: null }),
          }
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          returns: vi.fn(async () => {
            userChunkCalls += 1
            if (userChunkCalls === 1) {
              return {
                data: [{ student_id: '2026000', last_name: 'Lovelace', first_name: 'Ada', section: 'BSIT 2A' }],
                error: null,
              }
            }
            return { data: null, error: { message: 'chunk failed' } }
          }),
        }
      }),
    } as unknown as SupabaseClient

    const snapshot = await loadEventDetail(
      { orgId: 1, eventId: 'EVT-1', actorId: 1, studentId: 'ADMIN001', officer: true, canEditStatus: true },
      client,
    )

    expect(snapshot.eventStatus).toBe('found')
    expect(snapshot.event?.event_id).toBe('EVT-1')
    expect(snapshot.records).toBeNull()
    expect(snapshot.recordsError).toContain('scan history')
    expect(snapshot.summaries).toHaveLength(105)
    expect(userChunkCalls).toBe(2)
    expect(snapshot.roster['2026000']?.last_name).toBe('Lovelace')
    expect(snapshot.rosterWarning).toContain('Some student names')
  })

  it('wraps verification mode and permanent deletion RPCs safely', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { message: 'Cannot delete event with financial or sanction history' } })
      .mockResolvedValueOnce({ error: null })
    const client = { rpc } as unknown as SupabaseClient

    expect(await updateEventVerification(1, 'EVT-1', true, client)).toEqual({ ok: true, error: null })
    expect(rpc).toHaveBeenCalledWith('set_event_verification', { p_org: 1, p_event: 'EVT-1', p_verify: true })

    const blocked = await deleteEventPermanently('EVT-1', client)
    expect(blocked.ok).toBe(false)
    expect(blocked.error).toContain('financial or sanction history')

    const deleted = await deleteEventPermanently('EVT-2', client)
    expect(deleted).toEqual({ ok: true, error: null })
  })
})
