import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { manilaDate } from '../../lib/attendanceDate'
import { isUpcomingEvent } from '../events/lifecycle'
import { recentReports } from '../reporting/history'
import type { SavedReport } from '../reporting/history'
import { loadManagementCenterData } from './operations'
import type { ManagementSnapshot, ReportsPageLoader } from './operations'

export interface FlashMessage {
  kind: 'ok' | 'err'
  text: string
}

export interface UseManagementCenterDeps {
  loadCenter?: typeof loadManagementCenterData
  loadReportsPage?: ReportsPageLoader
  today?: () => string
}

interface ScopedManagementRecord {
  scopeKey: string
  attempt: number
  snapshot: ManagementSnapshot
}

export function useManagementCenter(
  orgId: number | undefined,
  actorId: number | undefined,
  enabled: boolean,
  deps: UseManagementCenterDeps = {},
) {
  const loadCenterFn = deps.loadCenter ?? loadManagementCenterData
  const loadReportsPageFn = deps.loadReportsPage ?? recentReports
  const today = (deps.today ?? manilaDate)()

  const scopeKey = enabled && orgId && actorId ? `${actorId}:${orgId}` : ''
  const [attempt, setAttempt] = useState(0)
  const [record, setRecord] = useState<ScopedManagementRecord | null>(null)
  const [extraReports, setExtraReports] = useState<{ scopeKey: string; attempt: number; rows: SavedReport[]; more: boolean | null }>({
    scopeKey: '',
    attempt: -1,
    rows: [],
    more: null,
  })
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [flash, setFlash] = useState<FlashMessage | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [reportEvent, setReportEvent] = useState('')

  const requestSeq = useRef(0)
  const activeScope = useRef(scopeKey)
  const activeAttempt = useRef(attempt)
  const pagingInFlight = useRef(false)
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    activeScope.current = scopeKey
    activeAttempt.current = attempt
  }, [scopeKey, attempt])

  useEffect(() => () => {
    if (flashTimer.current !== null) {
      clearTimeout(flashTimer.current)
      flashTimer.current = null
    }
  }, [])

  useEffect(() => {
    if (!scopeKey || !orgId) { return undefined }
    const seq = ++requestSeq.current
    const reqScope = scopeKey
    const reqAttempt = attempt
    let active = true

    void loadCenterFn(orgId).then((snapshot) => {
      if (!active || requestSeq.current !== seq || activeScope.current !== reqScope) { return }
      setRecord({ scopeKey: reqScope, attempt: reqAttempt, snapshot })
    })

    return () => { active = false }
  }, [scopeKey, orgId, attempt, loadCenterFn])

  const isCurrent = record !== null && record.scopeKey === scopeKey && record.attempt === attempt
  const snapshot = isCurrent ? record.snapshot : null
  const loading = Boolean(scopeKey) && !isCurrent

  const extraMatches = extraReports.scopeKey === scopeKey && extraReports.attempt === attempt
  const savedReports = useMemo(
    () =>
      snapshot
        ? extraMatches
          ? [...snapshot.savedReports, ...extraReports.rows]
          : snapshot.savedReports
        : [],
    [snapshot, extraMatches, extraReports.rows],
  )
  const moreHistory = snapshot
    ? extraMatches && extraReports.more !== null
      ? extraReports.more
      : snapshot.moreHistory
    : false

  const showFlash = useCallback((kind: 'ok' | 'err', text: string, autoClearMs = 3000) => {
    if (flashTimer.current !== null) {
      clearTimeout(flashTimer.current)
      flashTimer.current = null
    }
    setFlash({ kind, text })
    if (kind === 'ok' && autoClearMs > 0) {
      flashTimer.current = setTimeout(() => {
        flashTimer.current = null
        setFlash((current) => (current?.text === text ? null : current))
      }, autoClearMs)
    }
  }, [])

  const reload = useCallback(() => {
    setHistoryError(null)
    setAttempt((n) => n + 1)
  }, [])

  const loadOlderReports = useCallback(async () => {
    const last = savedReports.at(-1)
    if (!orgId || !last || pagingInFlight.current) { return false }
    const startScope = activeScope.current
    const startAttempt = activeAttempt.current
    pagingInFlight.current = true
    setLoadingHistory(true)
    setHistoryError(null)

    try {
      const { data, error } = await loadReportsPageFn(orgId, last.id)
      if (activeScope.current !== startScope || activeAttempt.current !== startAttempt) {
        return false
      }
      if (error || !data) {
        setHistoryError('Could not load older exports. Try again.')
        return false
      }
      setExtraReports((prev) => {
        const base = prev.scopeKey === startScope && prev.attempt === startAttempt ? prev.rows : []
        return {
          scopeKey: startScope,
          attempt: startAttempt,
          rows: [...base, ...data],
          more: data.length === 10,
        }
      })
      return true
    } catch {
      if (activeScope.current === startScope) {
        setHistoryError('Could not load older exports. Try again.')
      }
      return false
    } finally {
      pagingInFlight.current = false
      if (activeScope.current === startScope) {
        setLoadingHistory(false)
      }
    }
  }, [orgId, savedReports, loadReportsPageFn])

  const events = snapshot?.events ?? null
  const upcoming = (events ?? []).filter((event) => isUpcomingEvent(event, today)).reverse()

  return {
    loading,
    events,
    upcoming,
    eventsError: snapshot?.eventsError ?? null,
    todayAttendance: snapshot ? snapshot.todayAttendance : null,
    todayError: snapshot?.todayError ?? null,
    savedReports,
    reportsError: historyError ?? snapshot?.reportsError ?? null,
    moreHistory,
    loadingHistory,
    flash,
    modalOpen,
    reportEvent,
    setModalOpen,
    setReportEvent,
    showFlash,
    reload,
    loadOlderReports,
  }
}
