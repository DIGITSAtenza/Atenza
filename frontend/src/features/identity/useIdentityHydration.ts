import { useCallback, useEffect, useRef, useState } from 'react'
import { identityHydrationServices } from './data'
import { createIdentityRequestCoordinator, createIdentityResolver, emptyIdentity } from './hydration'
import type { IdentityState } from './hydration'

const resolveIdentity = createIdentityResolver(identityHydrationServices)

export function useIdentityHydration(userId: string | undefined) {
  const [identity, setIdentity] = useState<IdentityState>(emptyIdentity)
  const [loading, setLoading] = useState(true)
  const coordinator = useRef(createIdentityRequestCoordinator(resolveIdentity))

  const loadIdentity = useCallback(async (authUserId: string) => {
    let stale = false
    try {
      const outcome = await coordinator.current.load(authUserId)
      stale = outcome.stale
      if (outcome.identity) { setIdentity(outcome.identity) }
      return outcome.identity
    } finally {
      if (!stale) { setLoading(false) }
    }
  }, [])

  const resetIdentity = useCallback((pending: boolean, clearCache: boolean) => {
    coordinator.current.invalidate()
    if (clearCache) { identityHydrationServices.cacheScanner(null) }
    setIdentity(emptyIdentity)
    setLoading(pending)
  }, [])

  useEffect(() => {
    if (!userId) { return }
    const offline = () => setIdentity((previous) => ({ ...previous, status: 'offline' }))
    const retry = () => { if (navigator.onLine) { void loadIdentity(userId) } }
    window.addEventListener('offline', offline)
    window.addEventListener('online', retry)
    const interval = identity.status === 'unavailable' ? window.setInterval(retry, 30_000) : undefined
    return () => {
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', retry)
      window.clearInterval(interval)
    }
  }, [userId, identity.status, loadIdentity])

  const profileUnavailable = identity.status === 'unavailable' || (identity.status === 'offline' && !identity.profile)
  const scanVerified = identity.status === 'verified' && !!identity.scanner
  return { identity, loading, profileUnavailable, scanVerified, loadIdentity, resetIdentity }
}
