// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/')
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('consumes a Google callback once and restores the same user on reload', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-test-key')
  const user = { id: 'test-student', app_metadata: { provider: 'google' } }
  const auth = vi.fn(async (url: string) => {
    expect(String(url)).toBe('https://test.supabase.co/auth/v1/user')
    return Response.json(user)
  })
  vi.stubGlobal('fetch', auth)
  history.replaceState(null, '', '/#access_token=test-only&refresh_token=test-refresh&expires_in=3600&token_type=bearer')
  const first = (await import('../../lib/supabase')).supabase
  try {
    expect((await first.auth.getSession()).data.session?.user).toMatchObject(user)
    expect(location.hash).toBe('')
  } finally {
    await first.auth.dispose()
  }
  vi.resetModules()
  const restored = (await import('../../lib/supabase')).supabase
  try {
    expect((await restored.auth.getSession()).data.session?.user).toMatchObject(user)
    expect(auth).toHaveBeenCalledOnce()
  } finally {
    await restored.auth.dispose()
  }
})
