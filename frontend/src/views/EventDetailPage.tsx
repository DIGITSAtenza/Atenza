import { useCallback } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, MapPin, QrCode } from 'lucide-react'
import { AttendanceCases } from '../components/AttendanceCases'
import { useAuth } from '../context/AuthContext'
import { useReviewRevision } from '../features/attendance-reviews/ReviewProvider'
import { StationMonitor } from '../features/attendance-stations/StationMonitor'
import { EventScanHistoryTable, EventSummaryTable } from '../features/events/EventAttendanceTables'
import EventManagePanel from '../features/events/EventManagePanel'
import EventSessionWindows from '../features/events/EventSessionWindows'
import { isUpcomingEvent } from '../features/events/lifecycle'
import { useEventDetail } from '../features/events/useEventDetail'
import { useReportExport } from '../features/reporting/useReportExport'
import { manilaDate } from '../lib/attendanceDate'
import { canCreateEvents, canUseOfficerTools } from '../lib/types'
import type { UserProfile } from '../lib/types'
import './campus-home.css'
import './campus-events.css'

export default function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const { profile, roles, scanner } = useAuth()
  const back = `/events${useLocation().search}`

  if (!profile) {
    return <p role="status">Loading event…</p>
  }
  if (!eventId) {
    return (
      <div className="campus-home campus-events">
        <Link to={back}><ArrowLeft /> Back to events</Link>
        <p role="alert">This event is unavailable.</p>
      </div>
    )
  }

  return (
    <EventDetailContent
      key={`${profile.id}:${profile.org_id}:${eventId}`}
      eventId={eventId}
      profile={profile}
      roles={roles}
      scanner={scanner}
      back={back}
    />
  )
}

interface ContentProps {
  eventId: string
  profile: UserProfile
  roles: string[]
  scanner: ReturnType<typeof useAuth>['scanner']
  back: string
}

function EventDetailContent({ eventId, profile, roles, scanner, back }: ContentProps) {
  const navigate = useNavigate()
  const summaryRevision = useReviewRevision('summary:' + eventId)
  const canEditStatus = canCreateEvents(profile, roles)
  const officer = canUseOfficerTools(profile, roles)
  const reports = useReportExport()

  const handleDeleted = useCallback(() => {
    void navigate('/archive')
  }, [navigate])

  const detail = useEventDetail({
    orgId: profile.org_id,
    eventId,
    actorId: profile.id,
    studentId: profile.student_id,
    officer,
    canEditStatus,
    summaryRevision,
    onDeleted: handleDeleted,
  })

  if (detail.loading || !detail.snapshot) {
    return <p role="status">Loading event…</p>
  }

  const { event, eventStatus, eventError, records, recordsError, summaries, summariesError, roster, rosterWarning } =
    detail.snapshot

  if (!event) {
    return (
      <div className="campus-home campus-events">
        <Link to={back}><ArrowLeft /> Back to events</Link>
        <div className="home-row" role="alert">
          <span>{eventError ?? 'This event is unavailable.'}</span>
          {eventStatus === 'error' && (
            <button type="button" className="btn" onClick={detail.retry}>
              Retry
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="campus-home campus-events">
      <Link to={back}><ArrowLeft /> Events</Link>
      {detail.conflict && <p role="alert">{detail.conflict}</p>}
      {detail.actionNotice && (
        <div className="flash-message flash-success" role="status" style={{ marginBottom: 12 }}>
          {detail.actionNotice}
        </div>
      )}
      {detail.actionError && (
        <div className="flash-message flash-danger" role="alert" style={{ marginBottom: 12 }}>
          {detail.actionError}
        </div>
      )}

      <section className="home-paper">
        <h1>{event.event_name}</h1>
        <p className="home-row home-meta">
          <CalendarDays aria-hidden="true" />
          {event.event_date} · {event.event_id}
        </p>
        <p className="home-row home-meta">
          <MapPin aria-hidden="true" />
          {event.venue || 'Venue to be confirmed'}
        </p>
        <div className="home-row">
          <span className={`status-badge status-${event.status ?? 'upcoming'}`}>
            {event.status ?? 'upcoming'}
          </span>
          {isUpcomingEvent(event, manilaDate()) && (
            <Link
              className="btn btn-primary"
              to={`/my-qr?event_id=${encodeURIComponent(event.event_id)}`}
            >
              <QrCode aria-hidden="true" /> My ID
            </Link>
          )}
        </div>
        {event.description && <p className="home-message">{event.description}</p>}
      </section>

      {canEditStatus && (
        <EventManagePanel
          event={event}
          orgId={profile.org_id}
          savingMode={detail.savingMode}
          deleting={detail.deleting}
          confirmDeleteOpen={detail.confirmDeleteOpen}
          onChangeMode={(verify) => { void detail.changeVerificationMode(verify) }}
          onLifecycleRefresh={detail.handleLifecycleRefresh}
          onRequestDelete={detail.openDeleteConfirm}
          onCancelDelete={detail.closeDeleteConfirm}
          onConfirmDelete={() => { void detail.confirmDelete() }}
        />
      )}

      {scanner && event.station_names && (
        <StationMonitor
          key={JSON.stringify([scanner.auth_user_id, scanner.id, scanner.org_id, event.event_id])}
          event={event.event_id}
          org={scanner.org_id}
          actor={scanner.id}
          manage={canEditStatus}
        />
      )}

      <EventSessionWindows event={event} />

      <EventSummaryTable
        eventId={event.event_id}
        profile={profile}
        officer={officer}
        summaries={summaries}
        summariesError={summariesError}
        roster={roster}
        rosterWarning={rosterWarning}
        reports={reports}
        onRetry={detail.retry}
      />

      {typeof event.verify_identity === 'boolean' && (
        <AttendanceCases
          key={`${event.event_id}:${detail.attempt}:${profile.id}:${profile.org_id}:${event.status}`}
          event={event.event_id}
          completed={event.status === 'completed'}
        />
      )}

      <EventScanHistoryTable
        officer={officer}
        canEditStatus={canEditStatus}
        records={records}
        recordsError={recordsError}
        onRetry={detail.retry}
      />
    </div>
  )
}
