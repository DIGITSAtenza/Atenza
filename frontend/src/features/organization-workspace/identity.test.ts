import { expect, it, vi } from 'vitest'
import { identityHydrationServices } from '../identity/data'

const query = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
}))
const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { from: () => query, rpc } }))

it('takes admin access from the current membership and clears it when revoked', async () => {
  const profile = { id: 5, auth_user_id: 'u', org_id: 2, student_id: '1234567', section: '1', year_level: '1',
    first_name: 'Ana', last_name: 'Test', gender: '', middle_initial: null, date_of_birth: null, email: null,
    contact: null, photo: null, password_hash: null, is_verified: 1, is_admin: 1, is_super_admin: false,
    is_active: 1, email_verification_token: null, email_verified_at: null, created_at: null, updated_at: null }
  const row = { id: 2, name: 'Club', current: true, is_admin: false, is_active: true }
  query.maybeSingle.mockResolvedValue({ data: profile, status: 200 })
  rpc.mockResolvedValueOnce({ data: [row], status: 200 })
    .mockResolvedValueOnce({ data: [{ ...row, is_admin: true }], status: 200 })
    .mockResolvedValueOnce({ data: [], status: 200 })
  const { loadProfile, loadRoles, scannerFor } = identityHydrationServices
  expect((await loadProfile('u')).data?.is_admin).toBe(0)
  expect((await loadProfile('u')).data?.is_admin).toBe(1)
  const revoked = (await loadProfile('u')).data
  if (!revoked) { throw Error('Expected profile for membership recovery') }
  expect((await loadRoles(revoked)).data).toEqual([])
  expect(scannerFor('u', revoked, [])).toBeNull()
})
