import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, RefreshCw, Square } from 'lucide-react'
import { CaseAction } from '../components/AttendanceCases'
import Modal from '../components/Modal'
import ScanResult from '../components/ScanResult'
import type { ScanFeedback } from '../components/ScanResult'
import { useAuth } from '../context/AuthContext'
import { useScanSync } from '../context/ScanSync'
import { ScannerStation } from '../features/attendance-stations/ScannerStation'
import { useScannerStation } from '../features/attendance-stations/useScannerStation'
import type { DeliveryResult } from '../features/attendance/delivery'
import { loadRecentScans, loadScannerEvents } from '../features/attendance/scannerData'
import type { RecentScanRow } from '../features/attendance/scannerData'
import { restoreSelection, saveSelection } from '../features/attendance/selection'
import { manilaDate, manilaTimestamp } from '../lib/attendanceDate'
import type { ScannerIdentity } from '../lib/scannerIdentity'
import { SESSION_LABELS, SESSION_TYPES, isAdmin } from '../lib/types'
import type { AttendanceEvent } from '../lib/types'
import { useQrCamera } from '../lib/useQrCamera'
import { useScanCooldown } from '../lib/useScanCooldown'

export default function ScanPage() {
  const { scanner } = useAuth()
  return scanner && <Scanner key={`${scanner.auth_user_id}:${scanner.org_id}:${scanner.id}`} owner={scanner} />
}

function Scanner({ owner }: { owner: ScannerIdentity }) {
  const { profile, profileUnavailable, refreshProfile } = useAuth()
  const { id: currentUserId, org_id: currentOrgId } = owner
  const {
    online,
    canSend,
    getQueue,
    queueSnapshot,
    refreshQueue,
    toggle,
    offlineMode,
    onResult: onResultRef,
    revision,
    replay,
    message: syncMessage,
  } = useScanSync()

  const [events, setEvents] = useState<AttendanceEvent[]>([])
  const [selection, setSelection] = useState(() => restoreSelection(owner))
  const { event: selectedEvent, date: savedDate, session: sessionType } = selection
  const selectedRecord = events.find((event) => event.event_id === selectedEvent)
  const eventDate = selectedRecord?.event_date ?? savedDate
  const verify = selectedRecord?.verify_identity ?? selection.verify ?? false
  const stations = selectedRecord?.station_names

  const [feedback, setFeedback] = useState<ScanFeedback | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [eventError, setEventError] = useState('')
  const [manualId, setManualId] = useState('')
  const [reason, setReason] = useState('')
  const [explanation, setExplanation] = useState('')
  const [candidate, setCandidate] = useState<{ studentId: string; name?: string; reason?: string; expires: number } | null>(null)
  const pending = useRef(false)
  const [remaining, setRemaining] = useState(15)
  const cooldown = useScanCooldown()
  const [saving, setSaving] = useState(false)
  const busy = saving || cooldown.seconds > 0 || !!candidate
  const [recent, setRecent] = useState<RecentScanRow[]>([])
  const [enqueueError, setEnqueueError] = useState<string | null>(null)
  const [modeError, setModeError] = useState('')
  const [selectionError, setSelectionError] = useState('')

  const { replayable: pendingCount, attention: needsReviewCount, error: readError } = queueSnapshot
  const stationPending = readError || !queueSnapshot.rows
    ? null
    : queueSnapshot.rows.filter(
        (row) => row.event_id === selectedEvent && (row.status === 'queued' || row.status === 'retryable'),
      ).length
  const station = useScannerStation(owner, selectedEvent, stations, sessionType, stationPending, online, canSend)
  const locked = !station.ready
  const lastLocked = useRef('')

  useEffect(() => {
    if (station.state.phase === 'Locked') { lastLocked.current = selectedEvent }
    if (station.state.phase === 'Connected' && lastLocked.current === selectedEvent && selectedEvent) {
      lastLocked.current = ''
      void replay()
    }
  }, [selectedEvent, station.state.phase, replay])

  const processingRef = useRef(false)
  const activeEvent = useRef(selectedEvent)
  const selectionRef = useRef(selection)
  const cooldownStartRef = useRef(cooldown.start)
  useLayoutEffect(() => {
    activeEvent.current = selectedEvent
    selectionRef.current = selection
    cooldownStartRef.current = cooldown.start
  }, [selectedEvent, selection, cooldown.start])

  const updateSelection = useCallback((next: typeof selection) => {
    setSelection(next)
    try {
      saveSelection(owner, next)
      setSelectionError('')
    } catch {
      setSelectionError('Selection not saved. Check the event and session after reloading.')
    }
  }, [owner])

  const discard = useCallback(() => {
    if (!pending.current) { return }
    pending.current = false
    setCandidate(null)
    setManualId('')
    setFeedback({ status: 'dismissed', detail: 'Identity not confirmed. No scan saved.' })
    cooldownStartRef.current()
  }, [])

  const { phase, scannerRunning, startScanner, stopScanner } = useQrCamera({
    blocked: () => locked || processingRef.current || pending.current || cooldown.cooling(),
    onStart: () => setFeedback(null),
    onError: () => setFeedback({ status: 'unavailable', detail: 'Allow camera access or enter a student ID below.' }),
    onRead(payload) {
      if (payload && payload.eventId === selectedEvent) {
        void requestScan(payload.studentId, payload.name)
        return
      }
      cooldown.start()
      setFeedback({ status: 'failed', detail: payload ? 'Show the QR code for the selected event.' : 'Use an attendance QR code.' })
    },
  })

  const stopScannerRef = useRef(stopScanner)
  useLayoutEffect(() => {
    stopScannerRef.current = stopScanner
  }, [stopScanner])

  useEffect(() => {
    if (locked) {
      stopScannerRef.current()
      discard()
    }
  }, [locked, discard])

  const officerLabel = profile?.student_id ?? `Officer #${currentUserId}`
  const isAdminUser = Boolean(profile && isAdmin(profile))

  const showOutcome = useCallback((id: string, outcome: DeliveryResult) => {
    setFeedback((last) => {
      if (last?.id !== id) { return last }
      const detail = outcome.status === 'uncertain' ? `${last.detail}. Check Review & sync.` : last.detail
      return { id, detail, ...outcome }
    })
  }, [])

  useEffect(() => {
    onResultRef.current = showOutcome
    return () => { onResultRef.current = null }
  }, [onResultRef, showOutcome])

  useEffect(() => {
    if (!canSend || !selectedEvent) { return }
    let active = true
    void loadRecentScans(currentOrgId, selectedEvent, currentUserId, isAdminUser).then((result) => {
      if (!active || activeEvent.current !== selectedEvent) { return }
      if (!result.ok) {
        setHistoryError(result.error)
        return
      }
      setHistoryError('')
      setRecent(result.rows)
    })
    return () => { active = false }
  }, [canSend, selectedEvent, revision, currentOrgId, currentUserId, isAdminUser])

  useEffect(() => {
    if (!canSend) { return }
    let active = true
    const savedId = activeEvent.current

    void loadScannerEvents(currentOrgId, savedId).then((result) => {
      if (!active) { return }
      if (!result.ok) {
        setEventError(result.error)
        return
      }
      setEventError('')
      setEvents(result.events)

      const currentSelection = selectionRef.current
      if (currentSelection.event !== savedId) { return }
      if (result.missingSelected) {
        stopScannerRef.current()
        setFeedback(null)
        setHistoryError('')
        setRecent([])
        updateSelection({ event: '', date: '', session: currentSelection.session, verify: false })
        setEventError('The saved event is no longer available. Choose another event.')
      } else if (
        result.selected &&
        (currentSelection.date !== result.selected.event_date ||
          Boolean(currentSelection.verify) !== Boolean(result.selected.verify_identity))
      ) {
        updateSelection({
          ...currentSelection,
          date: result.selected.event_date,
          verify: Boolean(result.selected.verify_identity),
        })
      }
    })

    return () => { active = false }
  }, [canSend, currentOrgId, updateSelection])

  function pickEvent(eventId: string) {
    setFeedback(null)
    setHistoryError('')
    const chosen = events.find((event) => event.event_id === eventId)
    updateSelection({
      event: eventId,
      date: chosen?.event_date ?? '',
      session: sessionType,
      verify: Boolean(chosen?.verify_identity),
    })
    setRecent([])
  }

  useEffect(() => {
    if (!candidate) { return }
    const timer = window.setInterval(() => {
      const seconds = Math.ceil((candidate.expires - performance.now()) / 1000)
      if (seconds <= 0) { discard() }
      else { setRemaining(seconds) }
    }, 200)
    const hide = () => { if (document.hidden) { discard() } }
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [candidate, discard])

  async function requestScan(studentId: string, name?: string, manualReason?: string) {
    if (locked) { return }
    if (pending.current || processingRef.current || cooldown.cooling()) { return }
    if (verify) {
      pending.current = true
      setRemaining(15)
      setCandidate({ studentId, name, reason: manualReason, expires: performance.now() + 15_000 })
      return
    }
    await performScan(studentId, manualReason, false)
  }

  function confirmIdentity() {
    if (!candidate || !pending.current) { return }
    if (locked || performance.now() >= candidate.expires || document.hidden) {
      discard()
      return
    }
    pending.current = false
    setCandidate(null)
    void performScan(candidate.studentId, candidate.reason, true)
  }

  async function performScan(studentId: string, manualReason: string | undefined, confirmed: boolean): Promise<boolean> {
    if (locked || processingRef.current || cooldown.cooling()) { return false }
    cooldown.start()
    setEnqueueError(null)
    const queue = getQueue()
    if (!selectedEvent || !queue) {
      setFeedback({ status: 'failed', detail: 'Select an event first.' })
      return false
    }
    const captured = new Date()
    const today = manilaDate(captured)
    if (eventDate !== today) {
      setFeedback({
        status: 'failed',
        detail: eventDate
          ? `Event date: ${eventDate}. Today: ${today} PHT. Select today's event before scanning.`
          : 'Event date unavailable. Reconnect and select your event first.',
      })
      return false
    }
    const scanPayload = {
      manual_reason: manualReason,
      identity_confirmed: confirmed,
      student_id: studentId,
      event_id: selectedEvent,
      session_type: sessionType,
      scan_time: captured.toISOString(),
    }

    processingRef.current = true
    setSaving(true)
    const detail = `${studentId} · ${SESSION_LABELS[sessionType]}`
    try {
      await queue.capture(scanPayload, (id, status) => setFeedback({ id, status, detail }))
      if (manualReason) {
        setManualId('')
        setReason('')
        setExplanation('')
      }
      return true
    } catch (error) {
      setEnqueueError(`Could not save scan. Retry: ${String(error)}`)
      setFeedback({ status: 'failed', detail: `${detail}. Check device storage and try again.` })
      return false
    } finally {
      processingRef.current = false
      setSaving(false)
    }
  }

  const cameraStatus: ScanFeedback = phase === 'starting'
    ? { status: 'starting', detail: 'Allow camera access if prompted.' }
    : phase === 'running'
      ? { status: 'ready', detail: 'Hold one QR code in the frame.' }
      : { status: 'idle', detail: selectedEvent ? 'Start scanning or enter a student ID.' : 'Choose an event first.' }
  const countdown = cooldown.seconds ? `Ready in ${cooldown.seconds}s` : saving ? 'Saving…' : ''

  return (
    <div className="scan-container campus-task campus-scan">
      <div className="task-heading">
        <h1>Scan attendance</h1>
        <span className={`badge ${online ? 'status-active' : 'badge-warning'}`}>{online ? 'Online' : 'Offline'}</span>
      </div>
      <div className="scan-mode task-paper">
        <span id="scan-mode-help" role="status">
          <strong>{offlineMode ? 'Auto-sync paused' : !canSend ? 'Saving locally' : 'Auto-sync on'}</strong>
          {' · '}
          {pendingCount === null ? readError ? 'Queue unavailable' : 'Reading queue…' : `${pendingCount} pending`}
          {needsReviewCount !== null && needsReviewCount > 0 && <strong> · {needsReviewCount} need attention</strong>}
        </span>
        {readError && (
          <div role="alert">
            {readError}{' '}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void refreshQueue()}>
              Retry queue read
            </button>
          </div>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={offlineMode}
          aria-label="Offline Mode"
          aria-describedby="scan-mode-help"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => {
            try { toggle(); setModeError('') }
            catch { setModeError('Cannot save the switch setting. Check browser storage permissions.') }
          }}
        >
          Offline mode {offlineMode ? 'on' : 'off'}
        </button>
        <Link className="btn btn-ghost" to="/offline">
          <RefreshCw aria-hidden="true" /> Sync &amp; reviews
        </Link>
        {online && profileUnavailable && (
          <button type="button" className="btn btn-ghost" onClick={() => { void refreshProfile() }}>
            Retry verification
          </button>
        )}
        {modeError && <span role="alert">{modeError}</span>}
      </div>
      {enqueueError && <p role="alert">{enqueueError}</p>}

      <div className="scan-card">
        {candidate && (
          <Modal titleId="confirm-scan" dismiss={discard}>
            <div className="modal-content">
              <h2 id="confirm-scan">Confirm student identity</h2>
              <p>{candidate.name || 'Manual entry'} · {candidate.studentId}</p>
              <p>{selectedEvent} · {SESSION_LABELS[sessionType]}</p>
              <p>Compare with the student’s school ID. This attempt expires in {remaining} seconds.</p>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={discard}>Discard</button>
                <button type="button" className="btn btn-primary" onClick={confirmIdentity}>Confirm and record</button>
              </div>
            </div>
          </Modal>
        )}
        {selectedEvent && (
          <p className="station-mode">
            {verify ? 'Verification mode · Confirm each student' : 'Fast mode · Records on scan'}
          </p>
        )}
        <div className="scan-controls">
          <div className="form-group">
            <label htmlFor="scan-event">Event</label>
            <select
              id="scan-event"
              disabled={scannerRunning || busy || station.state.busy}
              className="form-control"
              value={selectedEvent}
              onChange={(e) => pickEvent(e.target.value)}
            >
              <option value="">Choose an event</option>
              {selectedEvent && !events.some((e) => e.event_id === selectedEvent) && (
                <option value={selectedEvent}>{selectedEvent} {savedDate} (saved event)</option>
              )}
              {events.map((ev) => (
                <option key={ev.event_id} value={ev.event_id}>
                  {ev.event_name} - {ev.event_date} PHT
                </option>
              ))}
            </select>
            {eventError && <p role="alert">{eventError}</p>}
            {selectionError && <p role="alert">{selectionError}</p>}
            {!selectedEvent && (
              <p className="small muted">Choose an event before scanning. Completed and cancelled events are hidden.</p>
            )}
          </div>
          <div className="form-group">
            <label htmlFor="scan-session-type">Session</label>
            <select
              id="scan-session-type"
              disabled={scannerRunning || busy || station.state.busy}
              className="form-control"
              value={sessionType}
              onChange={(e) => {
                updateSelection({ ...selection, session: e.target.value })
                setFeedback(null)
              }}
            >
              {SESSION_TYPES.map((s) => (
                <option key={s} value={s}>
                  {SESSION_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedEvent && <ScannerStation key={selectedEvent} model={station} disabled={busy || scannerRunning} />}
        <div className="scanner-container">
          <div id="qr-scanner" />
          <ScanResult feedback={feedback ?? cameraStatus} hideIdentity={!cooldown.seconds && !!feedback?.id} />
          <div className="scan-countdown" role="timer">
            {countdown || (phase === 'running' && feedback ? 'Ready for next scan' : '')}
          </div>
        </div>

        <div className="scan-actions">
          <button
            className="btn btn-primary"
            type="button"
            onClick={startScanner}
            disabled={locked || !selectedEvent || scannerRunning || busy}
          >
            <Camera aria-hidden="true" /> {phase === 'starting' ? 'Starting…' : scannerRunning ? 'Scanning…' : 'Start scanning'}
          </button>
          <button className="btn btn-ghost" type="button" onClick={stopScanner} disabled={!scannerRunning}>
            <Square aria-hidden="true" /> Stop
          </button>
        </div>

        <div className="manual-entry">
          <h2>Manual entry</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!/^\d{7}$/.test(manualId)) {
                setFeedback({ status: 'failed', detail: 'Enter a 7-digit student ID.' })
                return
              }
              if (!reason || (reason === 'Other' && !explanation.trim())) { return }
              void requestScan(manualId, undefined, reason === 'Other' ? `Other: ${explanation.trim()}` : reason)
            }}
          >
            <label>
              Reason for manual entry
              <select required value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)}>
                <option value="">Choose a reason</option>
                {['Damaged QR code', 'Student without a device', 'Camera malfunction', 'Accessibility accommodation', 'Other'].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            {reason === 'Other' && (
              <label>
                Explanation
                <input required maxLength={180} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
              </label>
            )}
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="manualStudentId">Student ID (7 digits)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  id="manualStudentId"
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value.replaceAll(/\D/g, '').slice(0, 7))}
                  required
                  pattern="\d{7}"
                />
              </div>
              <div className="form-group">
                <button type="submit" className="btn btn-primary" disabled={locked || busy || !selectedEvent}>
                  {cooldown.seconds ? `Wait ${cooldown.seconds}s` : saving ? 'Saving…' : 'Record'}
                </button>
              </div>
            </div>
            <p className="small muted" style={{ marginTop: 6 }}>
              Manual entry follows the same Offline Mode setting as the camera.
            </p>
          </form>
        </div>
      </div>

      <details className="recent-scans task-paper">
        <summary>Scan history</summary>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <span className="small muted">Recording as {officerLabel} · Org #{currentOrgId}</span>
        </div>
        <div role="status" className="small muted">{syncMessage}</div>
        <div className="scan-list">
          {historyError && <p role="status">{historyError}</p>}
          {!historyError && recent.length === 0 ? (
            <p className="empty-state">
              {canSend
                ? 'No scans recorded for this event yet.'
                : 'Reconnect to see recorded attendance. Local scans are in Sync & reviews.'}
            </p>
          ) : (
            recent.map((r) => (
              <div className="scan-item" key={r.id}>
                <div>
                  <div className="student-name">{r.student_name || r.student_id}</div>
                  <div className="scan-details">
                    {r.section || ''} • {SESSION_LABELS[r.session_type] ?? r.session_type} •{' '}
                    {manilaTimestamp(r.scan_time)}
                  </div>
                </div>
                <span className={`scan-status ${(r.status ?? 'present').toLowerCase()}`}>{r.status}</span>
                {online && <CaseAction action="mismatch" event={selectedEvent} record={r.id} />}
              </div>
            ))
          )}
        </div>
      </details>

      <div className="task-paper">
        <h2>Scanning offline</h2>
        <p className="small muted" style={{ margin: '4px 0 0' }}>
          Sign in and select an event online first. Use the same account and browser to resume. Saved scans retain their original capture time. Review the queue on the{' '}
          <Link to="/offline">Offline page</Link>.
        </p>
      </div>
    </div>
  )
}
