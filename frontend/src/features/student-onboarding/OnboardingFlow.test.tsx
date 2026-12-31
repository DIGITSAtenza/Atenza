// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import Onboarding from './OnboardingFlow'

const { auth, rpc, answer } = vi.hoisted(() => ({
  auth: {
    session: null as object | null,
    profile: null as object | null,
    identityVerified: false,
    refreshProfile: vi.fn(),
    signUp: vi.fn(),
  },
  rpc: vi.fn(),
  answer: vi.fn(),
}))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../../components/PublicLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('../../components/RouteGuard', () => ({ ProfileUnavailable: () => null }))
let node: HTMLDivElement
let root: ReturnType<typeof createRoot>
const render = () =>
  act(async () =>
    root.render(
      <MemoryRouter>
        <Onboarding />
      </MemoryRouter>,
    ),
  )
async function type(id: string, value: string) {
  const input = node.querySelector('#' + id)
  if (!input) {
    throw new Error('Missing ' + id)
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function submit() {
  await act(async () => {
    node.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}
beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', '')
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  sessionStorage.clear()
  node = document.createElement('div')
  root = createRoot(node)
  auth.session = null
  auth.profile = null
  auth.identityVerified = false
  rpc.mockReturnValue({ single: answer })
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
it('resumes verification with a cooldown and keeps credentials out of storage', async () => {
  auth.signUp.mockResolvedValue({ needsConfirmation: true })
  await render()
  await type('register-email', 'sam@example.org')
  await type('register-password', 'secret-value')
  await type('register-confirm-password', 'secret-value')
  await submit()
  expect(node.textContent).toContain('Verify your email')
  expect(node.textContent).toContain('Resend in')
  expect(JSON.stringify(sessionStorage)).not.toMatch(/sam@example|secret-value/)
  await act(async () => root.unmount())
  root = createRoot(node)
  await render()
  expect(node.textContent).toContain('Verify your email')
})
it('links a Google session by ID and waits for the correct hydrated organization', async () => {
  auth.session = { user: { id: 'a', email: 'sam@example.org', app_metadata: { provider: 'google' } } }
  answer.mockResolvedValue({ data: { status: 'linked', org_id: 2, user_id: 3 } })
  await render()
  await type('student-id', '0012345')
  await submit()
  expect(rpc).toHaveBeenCalledWith('student_onboarding', { p_student_id: '0012345', p_details: null })
  expect(auth.refreshProfile).toHaveBeenCalledOnce()
  const profile = { id: 3, student_id: '0012345', auth_user_id: 'a', org_id: 2, is_active: 1, is_verified: 1 }
  auth.profile = { ...profile, org_id: 1 }
  auth.identityVerified = true
  await render()
  expect(node.textContent).not.toContain('Open dashboard')
  auth.profile = profile
  await render()
  expect(node.textContent).toContain('Open dashboard')
})
it('reveals the details form only after resolution and resets on ID change', async () => {
  auth.session = { user: { id: 'b', email: 'new@example.org' } }
  answer.mockResolvedValue({ data: { status: 'details' } })
  await render()
  expect(node.querySelector('#register-first-name')).toBeNull()
  await type('student-id', '0012345')
  await submit()
  expect(node.querySelector('#register-first-name')).toBeTruthy()
  await type('student-id', '0012346')
  expect(node.querySelector('#register-first-name')).toBeNull()
})
