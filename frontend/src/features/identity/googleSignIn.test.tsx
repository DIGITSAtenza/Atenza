// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import LoginPage from '../../views/LoginPage'
import SignInPage from '../../views/SignInPage'
import Onboarding from '../student-onboarding/OnboardingFlow'

const { start } = vi.hoisted(() => ({ start: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { signInWithOAuth: start } } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ session: null }) }))
vi.mock('../../components/PublicLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('../../components/RouteGuard', () => ({ ProfileUnavailable: () => null }))

const settings = vi.fn<typeof fetch>()
let node: HTMLDivElement
let root: ReturnType<typeof createRoot>
const render = (path: string) => act(async () => {
  root.render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/register" element={<Onboarding />} />
      </Routes>
    </MemoryRouter>,
  )
})
const button = () => Array.from(node.querySelectorAll('button')).find((b) => /Google|Gmail/.test(b.textContent ?? ''))
const provider = (google: unknown) => settings.mockImplementation(async () => Response.json({ external: { google } }))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', settings)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-test-key')
  sessionStorage.clear()
  node = document.createElement('div')
  root = createRoot(node)
  start.mockResolvedValue({ error: null })
})

afterEach(async () => {
  await act(async () => root.unmount())
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.each(['/login', '/register', '/signin'])('hides disabled Google on %s and keeps email available', async (path) => {
  provider(false)
  await render(path)
  expect(button()).toBeUndefined()
  expect(node.querySelector('input[type="email"]')).toBeTruthy()
  if (path !== '/register') { expect(node.textContent).toContain('Forgot password?') }
})

it.each(['/login', '/register', '/signin'])('starts Google from %s with the app origin', async (path) => {
  provider(true)
  await render(path)
  expect(String(settings.mock.calls[0]?.[0])).toBe('https://test.supabase.co/auth/v1/settings')
  expect(settings.mock.calls[0]?.[1]?.headers).toEqual({ apikey: 'public-test-key' })
  await act(async () => button()?.click())
  expect(start).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: location.origin } })
})

it('rechecks before navigating when Google is disabled while the page is open', async () => {
  provider(true)
  await render('/login')
  expect(button()).toBeTruthy()
  provider(false)
  await act(async () => button()?.click())
  expect(button()).toBeUndefined()
  expect(start).not.toHaveBeenCalled()
  expect(node.textContent).toContain('Google sign-in is unavailable')
})

it('keeps password login usable on failure and rechecks after reconnect', async () => {
  settings.mockRejectedValueOnce(new Error('offline'))
  await render('/login')
  expect(button()).toBeUndefined()
  expect(node.querySelector('input[type="password"]')).toBeTruthy()
  provider('false')
  await act(async () => { window.dispatchEvent(new Event('online')) })
  expect(button()).toBeUndefined()
  provider(true)
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(button()).toBeTruthy()
})
