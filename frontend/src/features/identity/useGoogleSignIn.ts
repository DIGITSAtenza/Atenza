import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'

const unavailable = 'Google sign-in is unavailable. Use email and password or try again later.'

async function googleEnabled(): Promise<boolean> {
  const url: unknown = import.meta.env.VITE_SUPABASE_URL
  const apikey: unknown = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (typeof url !== 'string' || !url || typeof apikey !== 'string' || !apikey) { return false }
  try {
    const response = await fetch(new URL('/auth/v1/settings', url), {
      headers: { apikey },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) { return false }
    const settings: unknown = await response.json()
    if (!settings || typeof settings !== 'object' || !('external' in settings)) { return false }
    const providers = settings.external
    return providers !== null && typeof providers === 'object' && 'google' in providers && providers.google === true
  } catch {
    return false
  }
}

export function useGoogleSignIn(active = true) {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const revision = useRef(0)

  useEffect(() => {
    if (!active) { return }
    let disposed = false
    const refresh = () => {
      const id = ++revision.current
      void googleEnabled().then((available) => {
        if (!disposed && id === revision.current) { setEnabled(available) }
      })
    }
    refresh()
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      disposed = true
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [active])

  async function signIn() {
    // The SDK redirects immediately. Recheck before leaving a long-lived tab.
    if (!active || !enabled || !await googleEnabled()) {
      revision.current++
      setEnabled(false)
      return unavailable
    }
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      })
      return error ? unavailable : null
    } catch {
      return unavailable
    }
  }

  return { enabled: active ? enabled : false, signIn }
}
