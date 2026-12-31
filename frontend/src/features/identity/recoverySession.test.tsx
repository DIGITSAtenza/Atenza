// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'

const hydration = { setAccount: vi.fn(), load: vi.fn(), dispose: vi.fn() }
const token = (id: string) => 'test.' + btoa(JSON.stringify({ session_id: id })) + '.test'
vi.mock('./useIdentityHydration', () => ({
  useIdentityHydration: () => ({ identity: {}, hydration }),
}))
vi.mock('../attendance-reviews/ReviewProvider', () => ({
  ReviewProvider: ({ children }: { children: React.ReactNode }) => children,
}))

afterEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/')
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('restores only the recovery session after React remounts and clears it on a fresh login', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-test-key')
  const user = { id: 'student' }
  vi.stubGlobal('fetch', async (url: string) => {
    if (String(url).includes('/token')) {
      return Response.json({ user, access_token: token('new'), refresh_token: 'new', expires_in: 3600, token_type: 'bearer' })
    }
    return Response.json(user)
  })
  history.replaceState(null, '', '/reset-password#access_token=' + token('reset') +
    '&refresh_token=example&expires_in=3600&token_type=bearer&type=recovery')
  const { supabase } = await import('../../lib/supabase')
  const { AuthProvider, useAuth } = await import('../../context/AuthContext')
  const node = document.createElement('div')
  const root = createRoot(node)
  function State() {
    const { user, recovery, resetStatus, finishRecovery } = useAuth()
    if (!user) { return 'guest' }
    if (recovery) { return <button type="button" onClick={() => void finishRecovery()}>recovery</button> }
    return resetStatus === 'idle' ? 'normal' : resetStatus
  }
  try {
    await supabase.auth.getSession()
    // Let the SDK dispatch its deferred recovery event before React subscribes.
    await new Promise<void>(resolve => { setTimeout(resolve, 0) })
    expect(location.hash).toBe('')
    for (const key of ['initial', 'reload']) {
      await act(async () => root.render(<AuthProvider key={key}><State /></AuthProvider>))
      expect(node.textContent).toBe('recovery')
    }
    const signOut = vi.spyOn(supabase.auth, 'signOut').mockRejectedValueOnce(Error('offline'))
    await act(async () => node.querySelector('button')?.click())
    expect(node.textContent).toBe('retry')
    await act(async () => root.render(<AuthProvider key="retry"><State /></AuthProvider>))
    expect(node.textContent).toBe('retry')
    signOut.mockRestore()
    await act(async () => {
      await supabase.auth.signInWithPassword({ email: 'student@example.org', password: 'test' })
    })
    expect(node.textContent).toBe('normal')
    await act(async () => { await supabase.auth.signOut() })
    expect(node.textContent).toBe('guest')
  } finally {
    act(() => root.unmount())
    await supabase.auth.dispose()
  }
})
