import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { manilaDate } from '../../lib/attendanceDate'
import { studentEvents } from '../../lib/studentEvents'
import type { StudentEvent } from '../../lib/studentEvents'
import type { UserProfile } from '../../lib/types'
import { downloadQrCard } from './download'
import type { DownloadState, EventsLoadState, QrPreparationState } from './model'
import { prepareAttendanceQr } from './operations'
import { eligibleEventsForQr, resolveSelectedEventId } from './selection'

export interface UseStudentIdDeps {
  loadEvents?: (profile: UserProfile, options?: { fresh?: boolean }) => Promise<{ data: StudentEvent[] | null; error: unknown }>
  prepareQr?: (profile: UserProfile, eventId: string) => Promise<Exclude<QrPreparationState, { status: 'idle' } | { status: 'loading' }>>
  downloadQr?: typeof downloadQrCard
  today?: () => string
}

interface ScopedQrRecord {
  eventId: string
  attempt: number
  state: QrPreparationState
}

export function useStudentId(
  profile: UserProfile,
  requestedEventId: string | null,
  onSelectEventId: (eventId: string) => void,
  deps: UseStudentIdDeps = {},
) {
  const loadEventsFn = deps.loadEvents ?? studentEvents
  const prepareQrFn = deps.prepareQr ?? prepareAttendanceQr
  const downloadQrFn = deps.downloadQr ?? downloadQrCard
  const today = (deps.today ?? manilaDate)()

  const [eventsState, setEventsState] = useState<EventsLoadState>({ status: 'loading' })
  const [eventsAttempt, setEventsAttempt] = useState(0)
  const [qrRecord, setQrRecord] = useState<ScopedQrRecord | null>(null)
  const [qrAttempt, setQrAttempt] = useState(0)
  const [downloadState, setDownloadState] = useState<{ eventId: string; state: DownloadState }>({
    eventId: '',
    state: { status: 'idle' },
  })
  const [enlargedFor, setEnlargedFor] = useState<string | null>(null)

  const eventsReq = useRef(0)
  const qrReq = useRef(0)
  const downloadInFlight = useRef(false)
  const scopeKey = `${profile.org_id}:${profile.id}`
  const activeScope = useRef(scopeKey)

  useEffect(() => {
    activeScope.current = scopeKey
  }, [scopeKey])

  // Load eligible events for the current student & organization.
  useEffect(() => {
    const reqId = ++eventsReq.current
    const fresh = eventsAttempt > 0
    let active = true

    void loadEventsFn(profile, { fresh }).then(({ data, error }) => {
      if (!active || eventsReq.current !== reqId) { return }
      if (error || !data) {
        setEventsState({
          status: 'error',
          message: 'Could not load events. Check your connection and try again.',
        })
        return
      }
      setEventsState({
        status: 'ready',
        events: eligibleEventsForQr(data, today),
      })
    }).catch(() => {
      if (!active || eventsReq.current !== reqId) { return }
      setEventsState({
        status: 'error',
        message: 'Could not load events. Check your connection and try again.',
      })
    })

    return () => { active = false }
  }, [profile, eventsAttempt, loadEventsFn, today])

  const events = eventsState.status === 'ready' ? eventsState.events : []
  const selectedEventId = resolveSelectedEventId(requestedEventId, events, today)

  // Prepare live QR code whenever selectedEventId or retry counter changes.
  useEffect(() => {
    const reqId = ++qrReq.current
    let active = true

    if (!selectedEventId) {
      return () => { active = false }
    }

    void prepareQrFn(profile, selectedEventId).then((result) => {
      if (!active || qrReq.current !== reqId) { return }
      setQrRecord({ eventId: selectedEventId, attempt: qrAttempt, state: result })
    }).catch(() => {
      if (!active || qrReq.current !== reqId) { return }
      setQrRecord({
        eventId: selectedEventId,
        attempt: qrAttempt,
        state: {
          status: 'error',
          kind: 'render-error',
          message: 'Could not prepare your QR code. Please try again.',
          retryable: true,
        },
      })
    })

    return () => { active = false }
  }, [profile, selectedEventId, qrAttempt, prepareQrFn])

  const qrState = useMemo<QrPreparationState>(
    () =>
      !selectedEventId
        ? { status: 'idle' }
        : qrRecord && qrRecord.eventId === selectedEventId && qrRecord.attempt === qrAttempt
          ? qrRecord.state
          : { status: 'loading' },
    [selectedEventId, qrRecord, qrAttempt],
  )

  const activeDownloadState: DownloadState =
    downloadState.eventId === selectedEventId ? downloadState.state : { status: 'idle' }

  const selectEvent = useCallback((nextEventId: string) => {
    setEnlargedFor(null)
    setDownloadState({ eventId: nextEventId, state: { status: 'idle' } })
    onSelectEventId(nextEventId)
  }, [onSelectEventId])

  const clearSelection = useCallback(() => {
    selectEvent('')
  }, [selectEvent])

  const retryEvents = useCallback(() => {
    setEventsState({ status: 'loading' })
    setEventsAttempt((n) => n + 1)
  }, [])

  const retryQr = useCallback(() => {
    if (!selectedEventId) { return }
    setDownloadState({ eventId: selectedEventId, state: { status: 'idle' } })
    setQrAttempt((n) => n + 1)
  }, [selectedEventId])

  const saveOffline = useCallback(async () => {
    if (downloadInFlight.current || qrState.status !== 'ready') { return false }
    const startScope = activeScope.current
    const targetEventId = selectedEventId
    const { src, event } = qrState.code
    downloadInFlight.current = true
    setDownloadState({ eventId: targetEventId, state: { status: 'saving' } })
    try {
      const result = await downloadQrFn(src, event)
      if (activeScope.current !== startScope) { return false }
      setDownloadState({
        eventId: targetEventId,
        state: result.ok
          ? { status: 'saved', message: result.message }
          : { status: 'error', message: result.message },
      })
      return result.ok
    } finally {
      downloadInFlight.current = false
    }
  }, [downloadQrFn, qrState, selectedEventId])

  const openEnlarged = useCallback(() => {
    if (selectedEventId && qrState.status === 'ready') {
      setEnlargedFor(selectedEventId)
    }
  }, [selectedEventId, qrState.status])

  const closeEnlarged = useCallback(() => {
    setEnlargedFor(null)
  }, [])

  return {
    today,
    eventsState,
    events,
    selectedEventId,
    qrState,
    downloadState: activeDownloadState,
    enlarged: enlargedFor !== null && enlargedFor === selectedEventId && qrState.status === 'ready',
    selectEvent,
    clearSelection,
    retryEvents,
    retryQr,
    saveOffline,
    openEnlarged,
    closeEnlarged,
  }
}
