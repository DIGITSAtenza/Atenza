import { beforeEach, expect, it, vi } from 'vitest'
import { notificationSource } from './data'

const { request } = vi.hoisted(() => ({ request: vi.fn<typeof fetch>() }))

vi.mock('../../lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  return {
    supabase: createClient('https://notifications.invalid', 'test', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: request },
    }),
  }
})

const source = notificationSource(42, 9)

beforeEach(() => {
  request.mockReset().mockImplementation(async (_url, init) => {
    const headers = { 'Content-Range': '*/41' }
    return new Response(init?.method === 'GET' ? '[]' : null, { headers })
  })
})

function query(index: number) {
  const [url, init] = request.mock.calls[index]
  const { pathname, searchParams } = new URL(String(url))
  expect(pathname).toBe('/rest/v1/notifications')
  expect(searchParams.get('user_id')).toBe('eq.42')
  expect(searchParams.get('org_id')).toBe('eq.9')
  return { params: Object.fromEntries(searchParams), init }
}

it('uses an exact, unbounded scoped count independent of all three bounded lists', async () => {
  expect(await source.count()).toBe(41)
  await source.list('all')
  await source.list('unread')
  await source.list('reminders')
  const count = query(0)
  expect(count.init?.method).toBe('HEAD')
  expect(new Headers(count.init?.headers).get('prefer')).toContain('count=exact')
  expect(count.params.is_read).toBe('eq.0')
  expect(count.params.limit).toBeUndefined()
  expect(query(1).params).toMatchObject({ limit: '30', order: 'created_at.desc,id.desc' })
  expect(query(1).params.is_read).toBeUndefined()
  expect(query(2).params).toMatchObject({ limit: '30', is_read: 'eq.0' })
  expect(query(3).params).toMatchObject({ limit: '5', is_read: 'eq.0', type: 'eq.event' })
})

it('scopes mark-all to every unread row and restricts Home writes to selected event IDs', async () => {
  await source.markRead([])
  expect(request).not.toHaveBeenCalled()
  await source.markRead('all')
  await source.markRead([12, 25])
  const all = query(0)
  expect(all.init?.method).toBe('PATCH')
  expect(all.init?.body).toBe(JSON.stringify({ is_read: 1 }))
  expect(all.params).toEqual({ user_id: 'eq.42', org_id: 'eq.9', is_read: 'eq.0' })
  expect(query(1).params).toEqual({ ...all.params, type: 'eq.event', id: 'in.(12,25)' })
})

it('rejects missing totals and unsuccessful writes', async () => {
  request.mockResolvedValueOnce(new Response(null))
  await expect(source.count()).rejects.toThrow('Unread count unavailable')
  request.mockResolvedValueOnce(new Response('{"message":"Denied"}', { status: 403 }))
  await expect(source.markRead('all')).rejects.toMatchObject({ message: 'Denied' })
})
