import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { loadAnnouncementsData, publishAnnouncement } from './operations'

describe('announcement operations', () => {
  it('separates announcement load errors from event picker errors', async () => {
    const annQuery = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      returns: vi.fn().mockResolvedValue({
        data: [{ id: 1, announcement_id: 'ANN-1', event_id: 'EVT-1', title: 'Update', message: null, priority: 'normal', created_at: '2026-08-20T08:00:00Z' }],
        error: null,
      }),
    }
    const eventsQuery = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      returns: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Failed to fetch' },
      }),
    }
    const client = {
      from: vi.fn((table: string) => (table === 'announcements' ? annQuery : eventsQuery)),
    } as unknown as SupabaseClient

    const result = await loadAnnouncementsData(client)
    expect(result.items).toHaveLength(1)
    expect(result.itemsError).toBeNull()
    expect(result.events).toEqual([])
    expect(result.eventsError).toContain('connection')
  })

  it('publishes announcements via create_announcement RPC and maps errors', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { message: 'Officer access required' } })
    const client = { rpc } as unknown as SupabaseClient

    const ok = await publishAnnouncement(client, {
      event_id: 'EVT-1',
      title: 'Venue changed',
      message: 'Room 401',
      priority: 'high',
    })
    expect(ok).toEqual({ ok: true, error: null })
    expect(rpc).toHaveBeenCalledWith('create_announcement', {
      p_event_id: 'EVT-1',
      p_title: 'Venue changed',
      p_message: 'Room 401',
      p_priority: 'high',
    })

    const denied = await publishAnnouncement(client, {
      event_id: 'EVT-1',
      title: 'Venue changed',
      message: null,
      priority: 'normal',
    })
    expect(denied.ok).toBe(false)
    expect(denied.error).toContain('permission')
  })
})
