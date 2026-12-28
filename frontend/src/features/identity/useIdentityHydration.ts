import { useEffect, useState } from 'react'
import { identityHydrationServices } from './data'
import { createIdentityHydration, emptyIdentity } from './hydration'
import type { IdentityState } from './hydration'

export function useIdentityHydration(userId: string | undefined) {
  const [identity, setIdentity] = useState<IdentityState>(emptyIdentity)
  const [loading, setLoading] = useState(true)
  const [hydration] = useState(() => createIdentityHydration(identityHydrationServices, (next, pending) => {
    setIdentity(next)
    setLoading(pending)
  }))

  useEffect(() => {
    if (!userId) { return }
    const offline = () => setIdentity((previous) => ({ ...previous, status: 'offline' }))
    const retry = () => { if (navigator.onLine) { void hydration.load(userId) } }
    window.addEventListener('offline', offline)
    window.addEventListener('online', retry)
    const interval = identity.status === 'unavailable' ? window.setInterval(retry, 30_000) : undefined
    return () => {
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', retry)
      window.clearInterval(interval)
    }
  }, [userId, identity.status, hydration])

  const profileUnavailable = identity.status === 'unavailable' || (identity.status === 'offline' && !identity.profile)
  const scanVerified = identity.status === 'verified' && !!identity.scanner
  return { identity, loading, profileUnavailable, scanVerified, hydration }
}
