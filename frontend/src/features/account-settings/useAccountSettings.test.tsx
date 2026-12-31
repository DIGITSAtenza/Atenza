// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SettingsPage from '../../views/SettingsPage'
import ResetPasswordPage from '../../views/ResetPasswordPage'

const mocks = vi.hoisted(() => ({
  id: 'a', recovery: false, finishRecovery: vi.fn(), refreshProfile: vi.fn(),
  update: vi.fn(), change: vi.fn(), signOut: vi.fn(),
}))
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    ...mocks, user: { id: mocks.id, email: mocks.id + '@example.org' }, roles: [],
    profile: { id: 1, auth_user_id: mocks.id, org_id: 1, first_name: 'Ana', last_name: 'Santos', contact: '' },
  }),
}))
vi.mock('./profile', () => ({ updateProfile: mocks.update }))
vi.mock('./passwords', () => ({ changePassword: mocks.change, requestReset: vi.fn() }))
let node: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  mocks.id = 'a'
  mocks.recovery = false
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})
afterEach(() => {
  act(() => root.unmount())
  node.remove()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
function renderSettings() {
  act(() => root.render(<MemoryRouter><SettingsPage /></MemoryRouter>))
}
function type(id: string, value: string) {
  const input = node.querySelector<HTMLInputElement>('#' + id)
  if (!input) { throw Error('Missing input') }
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  return input
}

it('keeps rejected drafts, guards repeated submits and isolates account state', async () => {
  renderSettings()
  expect(node.querySelector<HTMLInputElement>('#email')?.readOnly).toBe(true)
  const contact = type('contact', '+639171234567')
  mocks.update.mockRejectedValueOnce(Error('Rejected'))
  await act(async () => { contact.form?.requestSubmit(); contact.form?.requestSubmit() })
  expect(mocks.update).toHaveBeenCalledOnce()
  expect(contact.value).toBe('+639171234567')
  expect(node.textContent).toContain('Rejected')
  type('new_password', 'sample')
  mocks.id = 'b'
  renderSettings()
  expect(node.querySelector<HTMLInputElement>('#new_password')?.value).toBe('')
  expect(node.querySelector<HTMLInputElement>('#contact')?.value).toBe('')
  expect(node.textContent).not.toContain('Rejected')
})

it('distinguishes a confirmed save from a failed refresh', async () => {
  renderSettings()
  const contact = type('contact', '+639171234567')
  await act(async () => contact.form?.requestSubmit())
  expect(contact.value).toBe('09171234567')
  expect(node.textContent).toContain('Contact saved. Refresh')
})
it('lets a student cancel recovery and retry a failed sign-out without submitting a password', async () => {
  mocks.recovery = true
  mocks.signOut.mockResolvedValueOnce('Cannot sign out').mockResolvedValueOnce(null)
  act(() => root.render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>))
  const cancel = node.querySelector<HTMLButtonElement>('button.btn-ghost')
  expect(cancel?.textContent).toBe('Cancel and sign out')
  await act(async () => cancel?.click())
  expect(node.textContent).toContain('Cannot sign out')
  await act(async () => cancel?.click())
  expect(mocks.signOut).toHaveBeenCalledTimes(2)
  expect(mocks.change).not.toHaveBeenCalled()
})
it('finishes recovery only after successful password change', async () => {
  mocks.recovery = true
  act(() => root.render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>))
  expect(node.querySelector('#current_password')).toBeNull()
  type('new_password', 'sample')
  const confirm = type('confirm_password', 'sample')
  mocks.change.mockRejectedValueOnce(Error('Expired'))
  await act(async () => confirm.form?.requestSubmit())
  expect(mocks.finishRecovery).not.toHaveBeenCalled()
  await act(async () => confirm.form?.requestSubmit())
  expect(mocks.finishRecovery).toHaveBeenCalledOnce()
  expect(confirm.value).toBe('')
})
