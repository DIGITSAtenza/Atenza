import { createContext, useContext, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createReviewStore } from './store'

const Context = createContext<ReturnType<typeof createReviewStore> | null>(null)

export function ReviewProvider({ org, actor, identity, children }: {
  org: number; actor: number; identity: string; children: ReactNode
}) {
  const store = useMemo(() => createReviewStore(org,actor,identity), [org,actor,identity])
  useLayoutEffect(() => store.start(), [store])
  return <Context.Provider value={store}>{children}</Context.Provider>
}

export function useReviews() {
  const store = useContext(Context)
  if (!store) { throw new Error('Missing review provider') }
  return store
}

export function useReviewRevision(key: string) {
  const store = useReviews()
  return useSyncExternalStore(store.subscribe, () => store.revision(key))
}
