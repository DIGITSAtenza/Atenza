import { expect, it, vi } from 'vitest'
import { updateProfile } from './profile'

const query = vi.hoisted(() => ({
  update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), single: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => query } }))
it('limits updates to the linked account and verifies the returned value', async () => {
  const user = { id: 4, auth_user_id: 'account' }
  query.single.mockResolvedValueOnce({ data: { id: 4, contact: null } })
  await updateProfile(user, 'contact', null)
  expect(query.update).toHaveBeenCalledWith({ contact: null })
  expect(query.eq).toHaveBeenCalledWith('auth_user_id', 'account')
  for (const data of [null, { id: 5, photo: null }, { id: 4, photo: 'old' }]) {
    query.single.mockResolvedValueOnce({ data })
    await expect(updateProfile(user, 'photo', null)).rejects.toThrow(/verify/)
  }
})
