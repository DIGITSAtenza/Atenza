import { expect, it, vi } from 'vitest'
import { activeWorkspace, memberships } from './model'
import { discover, switchWorkspace } from './operations'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
const row = { id: 2, name: 'Club', current: true, is_active: true, is_admin: false }

it('requires a unique, consistent current membership and never defaults to the first row', async () => {
  rpc.mockResolvedValueOnce({ data: [row], status: 200 })
  expect((await discover(2)).rows).toEqual([row])
  expect(memberships([row], 1)).toBeNull()
  expect(memberships([row, row], 2)).toBeNull()
  expect(memberships([{ ...row, is_admin: 'false' }], 2)).toBeNull()
  expect(activeWorkspace([{ ...row, current: false }])).toBeUndefined()
  expect(activeWorkspace([{ ...row, is_active: false }])).toBeUndefined()
})

it('distinguishes rejected, mismatched, lost and confirmed receipts', async () => {
  rpc.mockResolvedValueOnce({ error: { code: 'P0001' } })
    .mockResolvedValueOnce({ data: { switched: true, org_id: 1 } })
    .mockRejectedValueOnce(Error('disconnected'))
    .mockResolvedValueOnce({ data: { switched: true, org_id: 2 } })
  expect(await switchWorkspace(2)).toBe('rejected')
  expect(await switchWorkspace(2)).toBe('uncertain')
  expect(await switchWorkspace(2)).toBe('uncertain')
  expect(await switchWorkspace(2)).toBe('confirmed')
})
