import { Link, Navigate } from 'react-router-dom'
import { Check, ScanLine, ShieldCheck } from 'lucide-react'
import { ReviewInbox } from '../components/AttendanceCases'
import { useAuth } from '../context/AuthContext'
import CreateEventDialog from '../features/events/CreateEventDialog'
import ExportHistorySection from '../features/management/ExportHistorySection'
import ManagementOverview from '../features/management/ManagementOverview'
import UpcomingEventsSection from '../features/management/UpcomingEventsSection'
import { useManagementCenter } from '../features/management/useManagementCenter'
import { useReportExport } from '../features/reporting/useReportExport'
import { FINANCE_ENABLED } from '../lib/features'
import {
  canAccessAdminPanel,
  canCreateEvents,
  canPostAnnouncements,
  canUseOfficerTools,
  isRepresentativeOnly,
  managementRedirect,
} from '../lib/types'
import type { UserProfile } from '../lib/types'

/** Port of `templates/officer_dashboard.html`. */
export default function OfficerPage() {
  const { profile, roles } = useAuth()
  const redirect = managementRedirect(profile, roles)

  if (redirect) {
    return <Navigate to={redirect} replace />
  }
  if (!profile) {
    return <p className="small muted" role="status">Loading management center…</p>
  }

  return <ManagementCenterContent key={`${profile.id}:${profile.org_id}`} profile={profile} roles={roles} />
}

function ManagementCenterContent({ profile, roles }: { profile: UserProfile; roles: string[] }) {
  const fullAccess = canAccessAdminPanel(profile, roles)
  const canCreate = canCreateEvents(profile, roles)
  const canPost = canPostAnnouncements(profile, roles)
  const canViewAnalytics = canUseOfficerTools(profile, roles) && !isRepresentativeOnly(profile, roles)

  const management = useManagementCenter(profile.org_id, profile.id, true)
  const reports = useReportExport(() => { management.reload() })

  const activeCount = management.upcoming.filter((event) => event.status === 'active').length

  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Management center</h1>
          <p className="welcome-sub">
            <span>{profile.student_id ?? '—'}</span>
            <span style={{ opacity: 0.35 }}>•</span>
            <span>{profile.section ?? '—'}</span>
          </p>
        </div>
        <div className="header-actions">
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary btn-create-event"
              onClick={() => management.setModalOpen(true)}
            >
              Create event
            </button>
          )}
          <Link to="/scan" className="btn btn-ghost">
            <ScanLine aria-hidden="true" /> Scan attendance
          </Link>
        </div>
      </section>

      {management.flash && (
        <div
          className={`flash-message ${management.flash.kind === 'ok' ? 'flash-success' : 'flash-danger'}`}
          role={management.flash.kind === 'err' ? 'alert' : 'status'}
        >
          {management.flash.text}
        </div>
      )}

      <ReviewInbox />
      <nav className="task-tabs" aria-label="Management">
        <Link to="/events">Events</Link>
        <Link to="/offline">Sync &amp; reviews</Link>
        {FINANCE_ENABLED && <Link to="/finance">Finance</Link>}
        <Link to="/analytics">Analytics</Link>
        {fullAccess && <Link to="/admin">Administration</Link>}
      </nav>

      <ManagementOverview
        upcomingCount={management.upcoming.length}
        activeCount={activeCount}
        todayAttendance={management.todayAttendance}
        todayError={management.todayError}
        roleCount={roles.length}
        fullAccess={fullAccess}
        canPost={canPost}
        canViewAnalytics={canViewAnalytics}
        onRetry={management.reload}
      />

      <UpcomingEventsSection
        orgId={profile.org_id}
        loading={management.loading}
        events={management.events}
        upcoming={management.upcoming}
        eventsError={management.eventsError}
        canCreate={canCreate}
        onOpenCreate={() => management.setModalOpen(true)}
        onRetry={management.reload}
        onLifecycleRefresh={(conflict) => {
          if (conflict) {
            management.showFlash('err', conflict)
          }
          management.reload()
        }}
      />

      <ExportHistorySection
        events={management.events}
        reportEvent={management.reportEvent}
        savedReports={management.savedReports}
        reportsError={management.reportsError}
        moreHistory={management.moreHistory}
        loadingHistory={management.loadingHistory}
        reports={reports}
        onSelectEvent={management.setReportEvent}
        onLoadOlder={() => { void management.loadOlderReports() }}
        onRetry={management.reload}
      />

      <section className="access-info" aria-label="Access level">
        <div className="info-card">
          <h3>Your access</h3>
          {fullAccess ? (
            <p className="access-full" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={18} aria-hidden="true" />
              <span>Admin access — create events, post announcements, manage members and export reports.</span>
            </p>
          ) : (
            <p className="access-limited" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Check size={18} aria-hidden="true" />
              <span>Officer access — scan attendance, review requests and export reports.</span>
            </p>
          )}
          <p className="access-detail">Roles: {roles.length ? roles.join(', ') : 'None'}</p>
        </div>
      </section>

      {canCreate && (
        <CreateEventDialog
          owner={profile}
          open={management.modalOpen}
          onDismiss={() => management.setModalOpen(false)}
          onCreated={() => {
            management.showFlash('ok', 'Event created.')
            management.reload()
          }}
        />
      )}
    </div>
  )
}
