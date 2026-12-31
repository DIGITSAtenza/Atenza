import { beforeEach, expect, it, vi } from 'vitest'
import { changePassword, authMessage } from './passwords'

const auth = vi.hoisted(() => ({
  getSession: vi.fn(), signInWithPassword: vi.fn(), updateUser: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { auth } }))
beforeEach(() => {
  vi.clearAllMocks()
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'a' } } } })
  auth.updateUser.mockResolvedValue({ error: null })
})
const credentials = { email: 'a@example.org', current: 'before' }
it('stops password changes when the recovery session has expired', async () => {
  auth.getSession.mockResolvedValueOnce({ data: { session: null } })
  await expect(changePassword('a', 'after1', 'after1')).rejects.toThrow(/expired/)
  expect(auth.updateUser).not.toHaveBeenCalled()
  expect(authMessage({ status: 403, code: 'otp_expired' })).toContain('new reset link')
})
it('does not update after rejected credentials or network failure', async () => {
  auth.signInWithPassword.mockResolvedValue({ error: { status: 400, code: 'invalid_credentials' } })
  await expect(changePassword('a', 'after1', 'after1', credentials)).rejects.toThrow(/incorrect/)
  expect(authMessage({ status: 503 }, true)).toContain('connection')
  expect(authMessage({ status: 429 })).toContain('Too many')
  expect(auth.updateUser).not.toHaveBeenCalled()
})
it('verifies the signed-in identity and uses a distinct recovery path', async () => {
  auth.signInWithPassword.mockResolvedValue({ data: { user: { id: 'a' } } })
  await changePassword('a', 'after1', 'after1', credentials)
  expect(auth.updateUser).toHaveBeenCalledWith({ password: 'after1', current_password: 'before' })
  await changePassword('a', 'after2', 'after2')
  expect(auth.signInWithPassword).toHaveBeenCalledOnce()
  expect(auth.updateUser).toHaveBeenLastCalledWith({ password: 'after2' })
  await expect(changePassword('b', 'after3', 'after3')).rejects.toThrow(/expired/)
  expect(auth.updateUser).toHaveBeenCalledTimes(2)
})
