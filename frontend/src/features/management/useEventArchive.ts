import { useCallback, useEffect, useRef, useState } from 'react'
import { loadArchivedEvents } from './operations'
import type { ArchiveSnapshot } from './operations'

interface ScopedArchive {
  scopeKey: string
  attempt: number
  snapshot: ArchiveSnapshot
}

export function useEventArchive(
  orgId: number | undefined,
  actorId: number | undefined,
  loader: typeof loadArchivedEvents = loadArchivedEvents,
) {
  const scopeKey = orgId && actorId ? `${actorId}:${orgId}` : ''
  const [attempt, setAttempt] = useState(0)
  const [record, setRecord] = useState<ScopedArchive | null>(null)
  const [conflict, setConflict] = useState<string>()
  const requestSeq = useRef(0)

  useEffect(() => {
    if (!scopeKey || !orgId) { return undefined }
    const seq = ++requestSeq.current
    const reqScope = scopeKey
    const reqAttempt = attempt
    let active = true

    void loader(orgId).then((snapshot) => {
      if (!active || requestSeq.current !== seq) { return }
      setRecord({ scopeKey: reqScope, attempt: reqAttempt, snapshot })
    })

    return () => { active = false }
  }, [scopeKey, orgId, attempt, loader])

  const isCurrent = record !== null && record.scopeKey === scopeKey && record.attempt === attempt
  const loading = Boolean(scopeKey) && !isCurrent
  const events = isCurrent ? record.snapshot.events : []
  const error = isCurrent ? record.snapshot.error : null

  const refresh = useCallback((message?: string) => {
    setConflict(message)
    setAttempt((n) => n + 1)
  }, [])

  return {
    loading,
    events,
    error,
    conflict,
    refresh,
  }
}
