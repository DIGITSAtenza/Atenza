import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQrCamera } from '../lib/useQrCamera'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { SESSION_LABELS, SESSION_TYPES, isAdmin } from '../lib/types'
import type { AttendanceEvent, AttendanceRecord } from '../lib/types'
import ScanResult from '../components/ScanResult';
import type { ScanFeedback } from '../components/ScanResult';
import Modal from '../components/Modal'
import { CaseAction } from '../components/AttendanceCases'
import { ScannerStation } from '../components/AttendanceStations'
import { Camera, RefreshCw, Square } from 'lucide-react'
import { manilaDate, manilaTimestamp } from '../lib/attendanceDate'
import { useScanSync } from '../context/ScanSync'
import { useScanCooldown } from '../lib/useScanCooldown'
import { restoreSelection, saveSelection } from '../features/attendance/selection'
import type { ScannerIdentity } from '../lib/scannerIdentity'
import type { DeliveryResult } from '../features/attendance/delivery'
import { listPendingScans } from '../lib/offline'


export default function ScanPage() {
  const { scanner } = useAuth()
  return scanner && <Scanner key={`${scanner.auth_user_id}:${scanner.org_id}:${scanner.id}`} owner={scanner} />
}

function Scanner({ owner }: { owner: ScannerIdentity }) {
  const { profile, profileUnavailable, refreshProfile } = useAuth()
  const { auth_user_id: uid, id: currentUserId, org_id: currentOrgId } = owner
  const { online, canSend, getQueue, queueRevision, toggle, offlineMode, onResult, revision, message: syncMessage } = useScanSync()
  const [events, setEvents] = useState<AttendanceEvent[]>([])
  const [selection, setSelection] = useState(() => restoreSelection(owner))
  const { event: selectedEvent, date: savedDate, session: sessionType } = selection
  const eventDate = events.find(event => event.event_id === selectedEvent)?.event_date ?? savedDate
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [eventError, setEventError] = useState('')
  const [manualId, setManualId] = useState('')
  const [reason, setReason] = useState('')
  const [explanation, setExplanation] = useState('')
  const verify = events.find(event => event.event_id === selectedEvent)?.verify_identity ?? selection.verify ?? false
  const [candidate, setCandidate] = useState<{ studentId: string; name?: string; reason?: string; expires: number } | null>(null)
  const pending = useRef(false)
  const [remaining, setRemaining] = useState(15)
  const cooldown = useScanCooldown()
  const [saving, setSaving] = useState(false)
  const [locked, setLocked] = useState(false)
  const stations = events.find(e => e.event_id === selectedEvent)?.station_names
  const busy = saving || cooldown.seconds > 0 || !!candidate
  const [recent, setRecent] = useState<Pick<AttendanceRecord, 'id' | 'student_id' | 'student_name' | 'section' | 'session_type' | 'scan_time' | 'status'>[]>([])
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [readError, setReadError] = useState('')
  const [needsReviewCount, setNeedsReviewCount] = useState(0)
  const [enqueueError, setEnqueueError] = useState<string | null>(null)

  const processingRef = useRef(false)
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

  useEffect(() => {
    if (locked) { stopScanner() }
  }, [locked])
  const officerLabel = profile?.student_id ?? `Officer #${currentUserId}`
  const [modeError, setModeError] = useState('')
  const [selectionError, setSelectionError] = useState('')

  async function refreshPending() {
    try {
      const pending = await listPendingScans(currentUserId, currentOrgId, uid)
      setPendingCount(pending.filter(s => s.status === 'queued' || s.status === 'retryable').length)
      setNeedsReviewCount(pending.filter(s => s.status === 'rejected' || s.status === 'needs_review').length)
      setReadError('')
    } catch (error) {
      setPendingCount(null)
      setNeedsReviewCount(0)
      setReadError(`Queue unavailable: ${String(error)}`)
    }
  }

  useEffect(() => {
    const onFocus = () => { void refreshPending() }
    void refreshPending()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [queueRevision])

  function showOutcome(id: string, outcome: DeliveryResult) {
    setFeedback(last => {
      if (last?.id !== id) {
        return last
      }
      const detail = outcome.status === 'uncertain' ? `${last.detail}. Check Review & sync.` : last.detail
      return { id, detail, ...outcome }
    })
  }

  useEffect(() => {
    onResult.current = showOutcome
    return () => { onResult.current = null }
  }, [onResult])

  useEffect(() => {
    if (canSend && selectedEvent) {void loadRecent(selectedEvent)}
  }, [canSend, selectedEvent, revision])

  function updateSelection(next: typeof selection) {
    setSelection(next)
    try {
      saveSelection(owner, next)
      setSelectionError('')
    } catch {
      setSelectionError('Selection not saved. Check the event and session after reloading.')
    }
  }

  useEffect(() => {
    if (!canSend) {return}
    let active = true
    void supabase
      .from('events')
      .select('*')
      .eq('org_id', currentOrgId)
      .not('status', 'in', '(completed,cancelled)')
      .order('event_date', { ascending: false })
      .limit(50)
      .then(async ({ data, error }) => {
        if (!active) {return}
        if (error) {
          setEventError(`Cannot load events. Reconnect and reload. ${error.message}`)
          return
        }
        setEventError('')
        let selected = data?.find(e => e.event_id === selectedEvent)
        if (selectedEvent && !selected && data?.length === 50) {
          const lookup = await supabase.from('events').select('*').eq('org_id', currentOrgId)
            .eq('event_id', selectedEvent).not('status', 'in', '(completed,cancelled)').maybeSingle()
          if (!active) {return}
          if (lookup.error) {
            setEventError('Cannot check the saved event. Reconnect and retry.')
            return
          }
          selected = lookup.data
          if (selected) {data.push(selected)}
        }
        setEvents(data ?? [])
        if (selectedEvent && !selected) {
          stopScanner()
          pickEvent('')
          setEventError('The saved event is no longer available. Choose another event.')
        } else if (selected) {
          updateSelection({ ...selection, date: selected.event_date, verify: !!selected.verify_identity })
        }
      })
    return () => { active = false }
  }, [canSend, currentOrgId, selectedEvent, sessionType])

  function pickEvent(eventId: string) {
    setLocked(false)
    setFeedback(null)
    setHistoryError('')
    const chosen = events.find(event => event.event_id === eventId)
    updateSelection({ event: eventId, date: chosen?.event_date ?? '', session: sessionType, verify: !!chosen?.verify_identity })
    setRecent([])
  }

  const activeEvent = useRef(selectedEvent)
  useLayoutEffect(() => { activeEvent.current = selectedEvent }, [selectedEvent])
  async function loadRecent(eventId: string) {
    if (activeEvent.current !== eventId) {return}
    try {
      let query = supabase
        .from('attendance')
        .select('id,student_id,student_name,section,session_type,scan_time,status')
        .eq('org_id', currentOrgId)
        .eq('event_id', eventId)
      if (profile && !isAdmin(profile)) {query = query.eq('scanned_by', profile.id)}
      const { data, error } = await query
        .order('scan_time', { ascending: false })
        .limit(20)
      if (activeEvent.current !== eventId) {return}
      if (error) {throw error}
      setHistoryError('')
      setRecent(data ?? [])
    } catch {
      setHistoryError('Scan history could not refresh. Check your connection.')
    }
  }

  function discard() {
    if (!pending.current) {return}
    pending.current = false
    setCandidate(null)
    setManualId('')
    setFeedback({ status: 'dismissed', detail: 'Identity not confirmed. No scan saved.' })
    cooldown.start()
  }

  useEffect(() => {
    if (!candidate) {return}
    const timer = window.setInterval(() => {
      const seconds = Math.ceil((candidate.expires - performance.now()) / 1000)
      if (seconds <= 0) {discard()}
      else {setRemaining(seconds)}
    }, 200)
    const hide = () => { if (document.hidden) {discard()} }
    document.addEventListener('visibilitychange', hide)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', hide) }
  }, [candidate])

  async function requestScan(studentId: string, name?: string, manualReason?: string) {
    if (locked) { return }
    if (pending.current || processingRef.current || cooldown.cooling()) {return}
    if (verify) {
      pending.current = true
      setRemaining(15)
      setCandidate({ studentId, name, reason: manualReason, expires: performance.now() + 15_000 })
      return
    }
    await performScan(studentId, manualReason, false)
  }

  function confirmIdentity() {
    if (!candidate || !pending.current) {return}
    if (locked || performance.now() >= candidate.expires || document.hidden) {return discard()}
    pending.current = false
    setCandidate(null)
    void performScan(candidate.studentId, candidate.reason, true)
  }

  async function performScan(studentId: string, manualReason: string | undefined, confirmed: boolean): Promise<boolean> {
    if (processingRef.current || cooldown.cooling()) {return false}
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
      setFeedback({ status: 'failed', detail: eventDate
        ? `Event date: ${eventDate}. Today: ${today} PHT. Select today's event before scanning.`
        : 'Event date unavailable. Reconnect and select your event first.' })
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
      if (manualReason) { setManualId(''); setReason(''); setExplanation('') }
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
      <div className="task-heading"><h1>Scan attendance</h1>
        <span className={`badge ${online ? 'status-active' : 'badge-warning'}`}>{online ? 'Online' : 'Offline'}</span>
      </div>
      <div className="scan-mode task-paper">
        <span id="scan-mode-help" role="status">
          <strong>{offlineMode ? 'Auto-sync paused' : !canSend ? 'Saving locally' : 'Auto-sync on'}</strong>
          {' · '}{pendingCount === null ? readError || 'Reading queue…' : `${pendingCount} pending`}
          {needsReviewCount > 0 && <strong> · {needsReviewCount} need attention</strong>}
        </span>
        <button type="button" role="switch" aria-checked={offlineMode} aria-label="Offline Mode"
          aria-describedby="scan-mode-help" className="btn btn-ghost" disabled={busy}
          onClick={() => {
            try { toggle(); setModeError('') }
            catch { setModeError('Cannot save the switch setting. Check browser storage permissions.') }
          }}>
          Offline mode {offlineMode ? 'on' : 'off'}
        </button>
        <Link className="btn btn-ghost" to="/offline"><RefreshCw /> Sync &amp; reviews</Link>
        {online && profileUnavailable && <button type="button" className="btn btn-ghost" onClick={() => { void refreshProfile() }}>Retry verification</button>}
        {modeError && <span role="alert">{modeError}</span>}
      </div>
      {enqueueError && <p role="alert">{enqueueError}</p>}

      <div className="scan-card">
        {candidate && <Modal titleId="confirm-scan" dismiss={discard}>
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
        </Modal>}
        {selectedEvent && <p className="station-mode">{verify ? 'Verification mode · Confirm each student' : 'Fast mode · Records on scan'}</p>}
        <div className="scan-controls">
          <div className="form-group">
            <label htmlFor="scan-event">Event</label>
            <select
              id="scan-event"
              disabled={scannerRunning || busy}
              className="form-control"
              value={selectedEvent}
              onChange={e => pickEvent(e.target.value)}
            >
              <option value="">Choose an event</option>
              {selectedEvent && !events.some(e => e.event_id === selectedEvent) && (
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
            {!selectedEvent && <p className="small muted">Choose an event before scanning. Completed and cancelled events are hidden.</p>}
          </div>
          <div className="form-group">
            <label htmlFor="scan-session-type">Session</label>
            <select
              id="scan-session-type"
              disabled={scannerRunning || busy}
              className="form-control"
              value={sessionType}
              onChange={e => {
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

        {stations?.length ? <ScannerStation key={selectedEvent} operator={currentUserId} org={currentOrgId} event={selectedEvent} names={stations} session={sessionType} pending={pendingCount} onLock={setLocked} disabled={busy || scannerRunning || locked} /> : null}
        <div className="scanner-container">
          <div id="qr-scanner" />
          <ScanResult feedback={feedback ?? cameraStatus} hideIdentity={!cooldown.seconds && !!feedback?.id} />
          <div className="scan-countdown" role="timer">{countdown || (phase === 'running' && feedback ? 'Ready for next scan' : '')}</div>
        </div>

        <div className="scan-actions">
          <button className="btn btn-primary" type="button" onClick={startScanner} disabled={locked || !selectedEvent || scannerRunning || busy}>
            <Camera /> {phase === 'starting' ? 'Starting…' : scannerRunning ? 'Scanning…' : 'Start scanning'}
          </button>
          <button className="btn btn-ghost" type="button" onClick={stopScanner} disabled={!scannerRunning}>
            <Square /> Stop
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
              if (!reason || (reason === 'Other' && !explanation.trim())) {return}
              void requestScan(manualId, undefined, reason === 'Other' ? `Other: ${explanation.trim()}` : reason)
            }}
          >
            <label>Reason for manual entry
              <select required value={reason} disabled={busy} onChange={e => setReason(e.target.value)}>
                <option value="">Choose a reason</option>
                {['Damaged QR code', 'Student without a device', 'Camera malfunction', 'Accessibility accommodation', 'Other'].map(r => <option key={r}>{r}</option>)}
              </select>
            </label>
            {reason === 'Other' && <label>Explanation<input required maxLength={180} value={explanation} onChange={e => setExplanation(e.target.value)} /></label>}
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
            <p className="empty-state">{canSend ? 'No scans recorded for this event yet.' : 'Reconnect to see recorded attendance. Local scans are in Sync & reviews.'}</p>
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
