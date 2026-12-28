import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  CalendarDays,
  ChartNoAxesCombined,
  FileDown,
  FileUp,
  Megaphone,
  ShieldCheck,
  UserRoundCog,
  Users,
} from 'lucide-react'
import { ReviewInbox } from '../../components/AttendanceCases'
import SemesterTools from '../../components/SemesterTools'
import { FINANCE_ENABLED } from '../../lib/features'
import type { UserProfile } from '../../lib/types'
import { AdminMembersSection } from './AdminMembersSection'
import { exportAttendanceSheetCsv } from './types'
import type { RecordSet } from './types'

interface AdminOverviewSectionProps {
  records: RecordSet
  rolesByUser: Map<number, string[]>
  onVerify: (user: UserProfile) => Promise<void>
  onToggle: (user: UserProfile) => Promise<void>
  onDelete: (user: UserProfile) => Promise<void>
  onDeleteMany: (users: UserProfile[]) => Promise<void>
  onFlash: (kind: 'ok' | 'err', text: string) => void
  signedInAs: string
}

export function AdminOverviewSection({
  records,
  rolesByUser,
  onVerify,
  onToggle,
  onDelete,
  onDeleteMany,
  onFlash,
  signedInAs,
}: AdminOverviewSectionProps) {
  const stats = useMemo(() => {
    const officerIds = new Set(records.roles.filter((role) => role.is_active === 1).map((role) => role.user_id))
    return {
      total_users: records.users.length,
      total_officers: officerIds.size,
      total_admins: records.users.filter((user) => user.is_admin === 1).length,
      upcoming_events: records.events.filter((event) => event.status === 'upcoming').length,
      active_events: records.events.filter((event) => event.status === 'active').length,
    }
  }, [records])

  const unverified = useMemo(
    () => records.users.filter((user) => user.is_active === 1 && user.is_verified !== 1).slice(0, 25),
    [records.users],
  )

  async function handleGoogleSync() {
    const result = await exportAttendanceSheetCsv()
    if (result.error) {
      onFlash('err', result.error)
      return
    }
    onFlash('ok', `${result.count ?? 0} attendance row(s) exported as CSV — paste into Google Sheets.`)
  }

  return (
    <div className="admin-container campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Administration</h1>
          {signedInAs && <p className="muted">Signed in as {signedInAs}</p>}
        </div>
        <div className="header-actions">
          <Link to="/events" state={{ createEvent: true }} className="btn btn-primary">
            Create event
          </Link>
        </div>
      </section>

      <ReviewInbox />
      <nav className="task-tabs" aria-label="Administration">
        {unverified.length > 0 && <a href="#pending-members">Pending verification ({unverified.length})</a>}
        <a href="#members">Members</a>
        <Link to="/admin/officers">Officers</Link>
        <Link to="/offline">Sync &amp; reviews</Link>
        <Link to="/archive">Archive</Link>
      </nav>

      <details className="task-paper">
        <summary>Organization overview</summary>
        <div className="admin-stats">
          <div className="admin-stat-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
              <div className="stat-icon">
                <Users aria-hidden="true" />
              </div>
              <div>
                <div className="admin-stat-number">{stats.total_users}</div>
                <div className="admin-stat-label">Total Users</div>
              </div>
            </div>
          </div>
          <div className="admin-stat-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
              <div className="stat-icon">
                <UserRoundCog aria-hidden="true" />
              </div>
              <div>
                <div className="admin-stat-number">{stats.total_officers}</div>
                <div className="admin-stat-label">Officers</div>
              </div>
            </div>
          </div>
          <div className="admin-stat-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
              <div className="stat-icon">
                <ShieldCheck aria-hidden="true" />
              </div>
              <div>
                <div className="admin-stat-number">{stats.total_admins}</div>
                <div className="admin-stat-label">Admins</div>
              </div>
            </div>
          </div>
          <div className="admin-stat-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
              <div className="stat-icon">
                <CalendarDays aria-hidden="true" />
              </div>
              <div>
                <div className="admin-stat-number">{stats.upcoming_events}</div>
                <div className="admin-stat-label">Upcoming Events</div>
              </div>
            </div>
          </div>
          <div className="admin-stat-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
              <div className="stat-icon">
                <Activity aria-hidden="true" />
              </div>
              <div>
                <div className="admin-stat-number">{stats.active_events}</div>
                <div className="admin-stat-label">Active Events</div>
              </div>
            </div>
          </div>
        </div>
      </details>

      <details className="task-paper">
        <summary>Management tools</summary>
        <div className="quick-link-grid">
          <Link to="/admin/officers" className="quick-link">
            <span className="quick-icon">
              <UserRoundCog aria-hidden="true" />
            </span>
            <span>Manage Officers</span>
            <span className="small muted">Assign &amp; remove roles</span>
          </Link>
          <Link to="/bulk-import" className="quick-link">
            <span className="quick-icon">
              <FileUp aria-hidden="true" />
            </span>
            <span>Bulk Import</span>
            <span className="small muted">CSV roster upload</span>
          </Link>
          <Link to="/announcements" className="quick-link">
            <span className="quick-icon">
              <Megaphone aria-hidden="true" />
            </span>
            <span>Announcements</span>
            <span className="small muted">Push &amp; notify</span>
          </Link>
          <Link to="/analytics" className="quick-link">
            <span className="quick-icon">
              <ChartNoAxesCombined aria-hidden="true" />
            </span>
            <span>Analytics</span>
            <span className="small muted">Trends &amp; insights</span>
          </Link>
          <a
            href="#google-sync"
            className="quick-link"
            onClick={(e) => {
              e.preventDefault()
              void handleGoogleSync()
            }}
          >
            <span className="quick-icon">
              <FileDown aria-hidden="true" />
            </span>
            <span>Google Sync</span>
            <span className="small muted">Export reports</span>
          </a>
        </div>
      </details>

      {FINANCE_ENABLED && (
        <details className="task-paper">
          <summary>Semester management</summary>
          <SemesterTools users={records.users} />
        </details>
      )}

      <AdminMembersSection
        users={records.users}
        unverified={unverified}
        rolesByUser={rolesByUser}
        onVerify={onVerify}
        onToggle={onToggle}
        onDelete={onDelete}
        onDeleteMany={onDeleteMany}
        onFlash={onFlash}
      />
    </div>
  )
}
