import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/orgFeed', () => ({
  notifyOrgFeedInvalidation: vi.fn(),
}))

import { loadAnnouncementsData, publishAnnouncement } from './operations'

function testClient(request: typeof fetch) {
  return createClient('https://announcements.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: request },
  })
}

describe('announcement operations', () => {
  it('limits both lists to the active workspace even when a super-admin can read both', async () => {
    const client = testClient(async (url) => {
      const { pathname, searchParams } = new URL(String(url))
      const table = pathname.split('/').at(-1)
      const org = searchParams.get('org_id')
      const rows = [7, 9].filter(id => !org || org === `eq.${id}`)
      return Response.json(rows.map(id => ({ event_id: `${table}-${id}` })))
    })
    const result = await loadAnnouncementsData(client, 9)
    expect(result.items).toEqual([{ event_id: 'announcements-9' }])
    expect(result.events).toEqual([{ event_id: 'events-9' }])
  })

  it('separates announcement load errors from event picker errors', async () => {
    const client = testClient(async (url) => new URL(String(url)).pathname.endsWith('/events')
      ? Response.json({ message: 'Failed to fetch' }, { status: 400 })
      : Response.json([{ id: 1, event_id: 'EVT-1', title: 'Update' }]))

    const result = await loadAnnouncementsData(client, 9)
    expect(result.items).toHaveLength(1)
    expect(result.itemsError).toBeNull()
    expect(result.events).toEqual([])
    expect(result.eventsError).toContain('connection')
  })

  it('publishes announcements via create_announcement RPC and maps errors', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ message: 'Officer access required' }, { status: 403 }))
    const client = testClient(request)

    const ok = await publishAnnouncement(client, {
      event_id: 'EVT-1',
      title: 'Venue changed',
      message: 'Room 401',
      priority: 'high',
    })
    expect(ok).toEqual({ ok: true, error: null })
    const [url, init] = request.mock.calls[0]
    expect(new URL(String(url)).pathname).toBe('/rest/v1/rpc/create_announcement')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(JSON.stringify({
      p_event_id: 'EVT-1',
      p_title: 'Venue changed',
      p_message: 'Room 401',
      p_priority: 'high',
    }))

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
