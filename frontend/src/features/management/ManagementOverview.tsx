import { Link } from 'react-router-dom'
import {
  CalendarDays,
  ChartNoAxesCombined,
  CircleCheck,
  Lock,
  Megaphone,
  ScanLine,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react'

interface Props {
  upcomingCount: number
  activeCount: number
  todayAttendance: number | null
  todayError: string | null
  roleCount: number
  fullAccess: boolean
  canPost: boolean
  canViewAnalytics: boolean
  onRetry: () => void
}

export default function ManagementOverview({
  upcomingCount,
  activeCount,
  todayAttendance,
  todayError,
  roleCount,
  fullAccess,
  canPost,
  canViewAnalytics,
  onRetry,
}: Props) {
  const todayLabel = todayAttendance === null ? '—' : String(todayAttendance)
  return (
    <>
      <details className="task-paper">
        <summary>
          Overview · {todayAttendance === null ? 'today’s attendance unavailable' : `${todayAttendance} attendance records today`}
        </summary>
        {todayError && (
          <div className="home-row" role="status" style={{ marginTop: 8 }}>
            <span className="small muted">{todayError}</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onRetry}>
              Retry
            </button>
          </div>
        )}
        <section className="stats-grid" aria-label="Officer statistics">
          <div className="stat-card">
            <div className="stat-icon"><CalendarDays aria-hidden="true" /></div>
            <div className="stat-info">
              <span className="stat-value">{upcomingCount}</span>
              <span className="stat-label">Upcoming Events</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon"><CircleCheck aria-hidden="true" /></div>
            <div className="stat-info">
              <span className="stat-value">{todayLabel}</span>
              <span className="stat-label">Today&apos;s Attendance</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon"><Users aria-hidden="true" /></div>
            <div className="stat-info">
              <span className="stat-value">{roleCount}</span>
              <span className="stat-label">My Roles</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">
              {fullAccess ? <ChartNoAxesCombined aria-hidden="true" /> : <Lock aria-hidden="true" />}
            </div>
            <div className="stat-info">
              <span className="stat-value" style={{ fontSize: fullAccess ? undefined : 16 }}>
                {fullAccess ? activeCount : 'Limited'}
              </span>
              <span className="stat-label">{fullAccess ? 'Active Events' : 'Access Level'}</span>
            </div>
          </div>
        </section>
      </details>

      <details className="task-paper">
        <summary>Officer tools</summary>
        <div className="action-grid">
          <Link to="/scan" className="action-card">
            <span className="action-icon"><ScanLine aria-hidden="true" /></span>
            <span className="action-label">Scan attendance</span>
            <span className="small muted">AM / PM sessions</span>
          </Link>
          {canPost && (
            <Link to="/announcements" className="action-card">
              <span className="action-icon"><Megaphone aria-hidden="true" /></span>
              <span className="action-label">Announcements</span>
              <span className="small muted">Notify students</span>
            </Link>
          )}
          {canViewAnalytics && (
            <Link to="/analytics" className="action-card">
              <span className="action-icon"><ChartNoAxesCombined aria-hidden="true" /></span>
              <span className="action-label">Analytics</span>
              <span className="small muted">Trends &amp; reports</span>
            </Link>
          )}
          {fullAccess && (
            <Link to="/admin" className="action-card">
              <span className="action-icon"><ShieldCheck aria-hidden="true" /></span>
              <span className="action-label">Administration</span>
              <span className="small muted">Users &amp; verification</span>
            </Link>
          )}
          <Link to="/settings" className="action-card">
            <span className="action-icon"><Settings aria-hidden="true" /></span>
            <span className="action-label">Settings</span>
            <span className="small muted">Profile &amp; password</span>
          </Link>
        </div>
      </details>
    </>
  )
}
