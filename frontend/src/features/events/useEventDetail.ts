import { useCallback, useEffect, useRef, useState } from 'react'
import { invalidateStudentEvents } from '../../lib/studentEvents'
import { notifyOrgFeedInvalidation } from '../../lib/orgFeed'
import type { AttendanceEvent } from '../../lib/types'
import {
  deleteEventPermanently,
  loadEventDetail,
  updateEventVerification,
} from './detail'
import type { EventDetailSnapshot, LoadEventDetailParams } from './detail'

export interface UseEventDetailParams extends LoadEventDetailParams {
  summaryRevision: number
  onDeleted: () => void
}

export interface UseEventDetailDeps {
  load?: typeof loadEventDetail
  setVerification?: typeof updateEventVerification
  deleteEvent?: typeof deleteEventPermanently
  invalidateCache?: typeof invalidateStudentEvents
}

interface ScopedSnapshot {
  scopeKey: string
  attempt: number
  snapshot: EventDetailSnapshot
}

export function useEventDetail(
  params: UseEventDetailParams,
  deps: UseEventDetailDeps = {},
) {
  const {
    orgId,
    eventId,
    actorId,
    studentId,
    officer,
    canEditStatus,
    summaryRevision,
    onDeleted,
  } = params

  const loadFn = deps.load ?? loadEventDetail
  const setVerificationFn = deps.setVerification ?? updateEventVerification
  const deleteEventFn = deps.deleteEvent ?? deleteEventPermanently
  const invalidateCacheFn = deps.invalidateCache ?? invalidateStudentEvents

  const scopeKey = `${actorId}:${orgId}:${eventId}:${officer ? '1' : '0'}:${canEditStatus ? '1' : '0'}:${summaryRevision}`
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<ScopedSnapshot | null>(null)
  const [conflict, setConflict] = useState<string>()
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [savingMode, setSavingMode] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const loadSeq = useRef(0)
  const activeScope = useRef(scopeKey)
  const modeInFlight = useRef(false)
  const deleteInFlight = useRef(false)

  useEffect(() => {
    activeScope.current = scopeKey
  }, [scopeKey])

  useEffect(() => {
    if (!eventId) { return undefined }
    const seq = ++loadSeq.current
    let active = true

    void loadFn({
      orgId,
      eventId,
      actorId,
      studentId,
      officer,
      canEditStatus,
    }).then((snapshot) => {
      if (!active || loadSeq.current !== seq) { return }
      setLoaded({ scopeKey, attempt, snapshot })
    })

    return () => { active = false }
  }, [orgId, eventId, actorId, studentId, officer, canEditStatus, scopeKey, attempt, loadFn])

  const isCurrent = loaded !== null && loaded.scopeKey === scopeKey && loaded.attempt === attempt
  const snapshot = isCurrent ? loaded.snapshot : null
  const loading = Boolean(eventId) && !isCurrent

  const retry = useCallback(() => {
    setActionError(null)
    setAttempt((n) => n + 1)
  }, [])

  const handleLifecycleRefresh = useCallback((message?: string) => {
    setConflict(message)
    setActionError(null)
    setActionNotice(null)
    setAttempt((n) => n + 1)
  }, [])

  const changeVerificationMode = useCallback(async (verify: boolean) => {
    if (!eventId || !canEditStatus || modeInFlight.current || deleteInFlight.current) { return false }
    const startScope = activeScope.current
    modeInFlight.current = true
    setSavingMode(true)
    setActionError(null)
    setActionNotice(null)

    try {
      const result = await setVerificationFn(orgId, eventId, verify)
      if (activeScope.current !== startScope) { return false }
      if (!result.ok) {
        setActionError(result.error)
        return false
      }
      setLoaded((prev) => {
        if (!prev || prev.scopeKey !== startScope || !prev.snapshot.event) { return prev }
        const nextEvent: AttendanceEvent = { ...prev.snapshot.event, verify_identity: verify }
        return {
          ...prev,
          snapshot: {
            ...prev.snapshot,
            event: nextEvent,
          },
        }
      })
      setActionNotice(
        verify
          ? 'Verification mode enabled. Ask active stations to refresh.'
          : 'Fast mode enabled. Ask active stations to refresh.',
      )
      return true
    } finally {
      modeInFlight.current = false
      if (activeScope.current === startScope) {
        setSavingMode(false)
      }
    }
  }, [orgId, eventId, canEditStatus, setVerificationFn])

  const openDeleteConfirm = useCallback(() => {
    if (!canEditStatus || deleteInFlight.current) { return }
    setActionError(null)
    setConfirmDeleteOpen(true)
  }, [canEditStatus])

  const closeDeleteConfirm = useCallback(() => {
    if (deleteInFlight.current) { return }
    setConfirmDeleteOpen(false)
  }, [])

  const confirmDelete = useCallback(async () => {
    if (!eventId || !canEditStatus || deleteInFlight.current) { return false }
    const startScope = activeScope.current
    deleteInFlight.current = true
    setDeleting(true)
    setActionError(null)
    setActionNotice(null)

    try {
      const result = await deleteEventFn(eventId)
      if (activeScope.current !== startScope) { return false }
      if (!result.ok) {
        setConfirmDeleteOpen(false)
        setActionError(result.error)
        return false
      }
      setConfirmDeleteOpen(false)
      invalidateCacheFn()
      notifyOrgFeedInvalidation()
      onDeleted()
      return true
    } finally {
      deleteInFlight.current = false
      if (activeScope.current === startScope) {
        setDeleting(false)
      }
    }
  }, [eventId, canEditStatus, deleteEventFn, invalidateCacheFn, onDeleted])

  return {
    loading,
    attempt,
    snapshot,
    conflict,
    actionError,
    actionNotice,
    savingMode,
    deleting,
    confirmDeleteOpen,
    retry,
    handleLifecycleRefresh,
    changeVerificationMode,
    openDeleteConfirm,
    closeDeleteConfirm,
    confirmDelete,
  }
}
