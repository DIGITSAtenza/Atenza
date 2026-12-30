import { useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import type { UserProfile } from '../lib/types'
import AttendanceQrCard from '../features/student-id/AttendanceQrCard'
import EnlargedQrModal from '../features/student-id/EnlargedQrModal'
import StudentIdHeader from '../features/student-id/StudentIdHeader'
import { useStudentId } from '../features/student-id/useStudentId'

export default function MyQrPage() {
  const { profile } = useAuth()
  if (!profile) { return <p role="status">Loading your ID…</p> }
  return <StudentId key={`${profile.org_id}:${profile.id}`} profile={profile} />
}

function StudentId({ profile }: { profile: UserProfile }) {
  const [params, setParams] = useSearchParams()
  const requestedEventId = params.get('event_id')

  const handleSelectEventId = useCallback((nextEventId: string) => {
    if (nextEventId) {
      setParams({ event_id: nextEventId }, { replace: true })
    } else {
      setParams({}, { replace: true })
    }
  }, [setParams])

  const studentId = useStudentId(profile, requestedEventId, handleSelectEventId)
  const { eventsState, events, selectedEventId, qrState, downloadState, enlarged, today } = studentId
  const hasUnknownSelection =
    Boolean(selectedEventId) && !events.some((ev) => ev.event_id === selectedEventId)

  return (
    <div className="campus-task campus-id">
      <div className="task-heading">
        <h1>My ID</h1>
        <Link to="/events">Events</Link>
      </div>

      <section className="task-paper">
        <StudentIdHeader profile={profile} />

        <label htmlFor="eventSelect">Attendance event</label>
        <select
          id="eventSelect"
          value={selectedEventId}
          disabled={eventsState.status === 'loading' || (!events.length && !hasUnknownSelection)}
          onChange={(e) => studentId.selectEvent(e.target.value)}
        >
          <option value="">
            {eventsState.status === 'loading' ? 'Loading events…' : 'Choose an event'}
          </option>
          {hasUnknownSelection && (
            <option value={selectedEventId}>{selectedEventId}</option>
          )}
          {events.map((ev) => (
            <option key={ev.event_id} value={ev.event_id}>
              {ev.event_date === today ? 'Today' : ev.event_date} · {ev.event_name}
            </option>
          ))}
        </select>

        {eventsState.status === 'error' && (
          <p role="alert">
            {eventsState.message}{' '}
            <button type="button" className="btn" onClick={studentId.retryEvents}>
              Retry
            </button>
          </p>
        )}

        {qrState.status === 'idle' && (
          <p className="muted" role="status">
            {eventsState.status === 'ready' && events.length === 0
              ? 'No current or upcoming events.'
              : 'Choose an event to show your attendance QR code.'}
          </p>
        )}

        {qrState.status === 'loading' && (
          <p role="status">Preparing your QR code…</p>
        )}

        {qrState.status === 'error' && (
          <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p>{qrState.message}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {qrState.retryable && (
                <button type="button" className="btn" onClick={studentId.retryQr}>
                  Retry
                </button>
              )}
              {requestedEventId && (
                <button type="button" className="btn btn-ghost" onClick={studentId.clearSelection}>
                  Choose another event
                </button>
              )}
            </div>
          </div>
        )}

        {qrState.status === 'ready' && (
          <>
            <AttendanceQrCard
              code={qrState.code}
              downloadState={downloadState}
              onEnlarge={studentId.openEnlarged}
              onSaveOffline={() => { void studentId.saveOffline() }}
            />
            {enlarged && (
              <EnlargedQrModal
                profile={profile}
                code={qrState.code}
                onClose={studentId.closeEnlarged}
              />
            )}
          </>
        )}
      </section>
    </div>
  )
}
