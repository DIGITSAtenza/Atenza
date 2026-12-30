import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { onNetworkChange } from '../lib/offline'
import { createQueueStore } from '../features/attendance/queueStore'
import { attendanceQueue, replaySummary } from '../features/attendance/delivery'
import type { DeliveryResult } from '../features/attendance/delivery'
import { supabase } from '../lib/supabase'
import { useOfflineMode } from '../lib/useOfflineMode'

const network = () => navigator.onLine

function useQueueSync() {
  const { scanner, scanVerified, loading, recovery } = useAuth()
  const uid = scanner?.auth_user_id ?? ''
  const org = scanner?.org_id ?? null
  const officer = scanner?.id ?? null
  const online = useSyncExternalStore(onNetworkChange, network)
  const { enabled, paused, toggle } = useOfflineMode(uid, org, officer)
  const canSend = online && scanVerified && !loading && !recovery && !!uid
  const scope = `${uid}:${org}:${officer}`
  const syncScope = `${scope}:${canSend ? '1' : '0'}`
  const active = useRef('')
  const onResult = useRef<((id: string, result: DeliveryResult) => void) | null>(null)
  const [syncUi, setSyncUi] = useState<{ key: string; syncing: boolean; message: string }>({
    key: syncScope,
    syncing: false,
    message: '',
  })
  const [revision, setRevision] = useState(0)
  const queue = useMemo(() => createQueueStore(officer, org, uid), [officer, org, uid])
  const currentQueue = useRef(queue)
  useLayoutEffect(() => {
    currentQueue.current = queue
    return () => queue.invalidate()
  }, [queue])
  const queueSnapshot = useSyncExternalStore(queue.subscribe, queue.get)

  const refreshQueue = queue.refresh
  useEffect(() => {
    const refresh = () => { void refreshQueue() }
    refresh()
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [refreshQueue])

  useLayoutEffect(() => {
    active.current = canSend ? scope : ''
    return () => { active.current = '' }
  }, [scope, canSend])

  const syncing = syncUi.key === syncScope ? syncUi.syncing : false
  const message = syncUi.key === syncScope ? syncUi.message : ''

  // The camera callback outlives the render that registered it.
  const blocked = useCallback(() => active.current !== scope || !navigator.onLine, [scope])
  const getQueue = useCallback(() => {
    if (!uid || !org || !officer) {
      return null
    }
    return attendanceQueue(supabase, { id: officer, org_id: org, auth_user_id: uid }, {
      blocked, paused,
      changed: () => { void refreshQueue() },
      result: (id, outcome) => {
        if (currentQueue.current !== queue) {
          return
        }
        onResult.current?.(id, outcome)
        if (outcome.status === 'synced' || outcome.status === 'duplicate' || outcome.status === 'needs_review') {
          setRevision(v => v + 1)
        }
      },
    })
  }, [uid, org, officer, queue, blocked, paused, refreshQueue])
  const replay = useCallback(async (manual = false) => {
    const queue = getQueue()
    if (!queue) {
      return
    }
    let started = false
    try {
      const summary = await queue.replay(manual, () => {
        started = true
        if (!blocked()) {
          setSyncUi((prev) => ({
            key: syncScope,
            syncing: true,
            message: prev.key === syncScope ? prev.message : '',
          }))
        }
      })
      if (summary && !blocked() && (manual || Object.values(summary).some(Boolean))) {
        const text = replaySummary(summary)
        setSyncUi((prev) => ({
          key: syncScope,
          syncing: prev.key === syncScope ? prev.syncing : false,
          message: text,
        }))
      }
    } catch (error) {
      if (!blocked()) {
        const text = `Sync interrupted. Retry in Review & sync. ${String(error)}`
        setSyncUi((prev) => ({
          key: syncScope,
          syncing: prev.key === syncScope ? prev.syncing : false,
          message: text,
        }))
      }
    } finally {
      if (started && active.current === scope) {
        setSyncUi((prev) => ({
          key: syncScope,
          syncing: false,
          message: prev.key === syncScope ? prev.message : '',
        }))
      }
    }
  }, [scope, syncScope, getQueue, blocked])

  useEffect(() => {
    if (!canSend || enabled) { return }
    const resume = () => { void replay() }
    resume()
    window.addEventListener('focus', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      window.removeEventListener('focus', resume)
      window.removeEventListener('pageshow', resume)
    }
  }, [canSend, enabled, replay])

  return { online, canSend, getQueue, queueSnapshot, refreshQueue, offlineMode: enabled, toggle, syncing, revision, message, onResult, replay }
}

const ScanSync = createContext<ReturnType<typeof useQueueSync> | null>(null)

export function ScanSyncProvider({ children }: { children: ReactNode }) {
  const sync = useQueueSync()
  return <ScanSync.Provider value={sync}>{children}</ScanSync.Provider>
}

export function useScanSync() {
  const sync = useContext(ScanSync)
  if (!sync) { throw Error('Missing ScanSyncProvider') }
  return sync
}
