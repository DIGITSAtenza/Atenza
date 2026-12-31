// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'

const { auth, pass } = vi.hoisted(() => ({
  auth: vi.fn(),
  pass: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('./lib/supabase', () => ({ supabase: {} }))
vi.mock('./context/AuthContext', () => ({ AuthProvider: pass, useAuth: auth }))
vi.mock('./context/ScanSync', () => ({ ScanSyncProvider: pass }))
vi.mock('./features/notifications/NotificationProvider', () => ({ NotificationProvider: pass }))
vi.mock('./components/Layout', () => ({ default: pass }))
vi.mock('./components/RouteTitle', () => ({ default: () => null }))
vi.mock('./views/LandingPage', () => ({ default: () => 'Welcome' }))
vi.mock('./views/DashboardPage', () => ({ default: () => 'Dashboard' }))
vi.mock('./views/LinkProfilePage', () => ({ default: () => 'Student profile' }))
vi.mock('./views/ResetPasswordPage', () => ({ default: () => 'Reset password' }))
vi.mock('./views/AdminPage', () => ({ default: () => 'Admin panel' }))

let node: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  history.replaceState(null, '', '/')
  node = document.createElement('div')
  root = createRoot(node)
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})

it.each(['google', 'email'])('routes an unlinked %s session to onboarding after hydration', async provider => {
  const user = { app_metadata: { provider } }
  const state = { session: { user }, user, profile: null }
  auth.mockReturnValue({ ...state, loading: true })
  await act(async () => root.render(<App />))
  expect(location.pathname).toBe('/')
  expect(node.textContent).toContain('Loading')
  auth.mockReturnValue({ ...state, loading: false })
  await act(async () => root.render(<App />))
  expect(location.pathname).toBe('/link-profile')
  expect(node.textContent).toBe('Student profile')
})

it('shows the landing page only to guests', async () => {
  auth.mockReturnValue({ session: null, user: null, profile: null })
  await act(async () => root.render(<App />))
  expect(node.textContent).toBe('Welcome')
})

it.each(['recovery', 'retry'])('keeps staff deep links in password reset during %s', async phase => {
  history.replaceState(null, '', '/admin')
  const user = { id: 'staff' }
  auth.mockReturnValue({
    session: { user }, user, profile: { id: 1, is_admin: 1 }, roles: [],
    recovery: phase === 'recovery', resetStatus: phase === 'retry' ? 'retry' : 'idle',
  })
  await act(async () => root.render(<App />))
  expect(location.pathname).toBe('/reset-password')
  expect(node.textContent).toBe('Reset password')
})

it('keeps a linked Google user on the dashboard', async () => {
  const user = { app_metadata: { provider: 'google' } }
  auth.mockReturnValue({ session: { user }, user, profile: { id: 1 } })
  await act(async () => root.render(<App />))
  expect(node.textContent).toBe('Dashboard')
})

it('offers retry when the profile lookup fails', async () => {
  auth.mockReturnValue({ session: {}, profile: null, profileUnavailable: true })
  await act(async () => root.render(<App />))
  expect(node.textContent).toContain('Cannot verify your profile')
  expect(location.pathname).toBe('/')
})
