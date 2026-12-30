import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import AttendanceAnalyticsView from '../features/analytics/AttendanceAnalyticsView'
import { canManageSanctions, canUseOfficerTools, FINANCE_ROLES, isRepresentativeOnly } from '../lib/types'
import SanctionAnalytics from './SanctionAnalytics'

export default function AnalyticsPage() {
  const { profile, roles } = useAuth()
  const [params] = useSearchParams()

  if (!profile) {
    return <p className="small muted" role="status">Loading analytics…</p>
  }

  const representative = isRepresentativeOnly(profile, roles)
  const canReport = canUseOfficerTools(profile, roles) && !representative
  const scopeKey = `${profile.id}:${profile.org_id}`

  if (!canManageSanctions(profile, roles)) {
    return (
      <AttendanceAnalyticsView
        key={scopeKey}
        orgId={profile.org_id}
        actorId={profile.id}
        canReport={canReport}
        representative={representative}
      />
    )
  }

  const finance = roles.some((role) => FINANCE_ROLES.includes(role))
  const view = params.get('view')
  const sanctions = view === 'sanctions' || (view !== 'attendance' && finance)

  return (
    <div className="campus-task">
      <nav className="task-tabs" aria-label="Analytics reports">
        <Link aria-current={sanctions ? 'page' : undefined} to="?view=sanctions">Sanctions</Link>
        <Link aria-current={!sanctions ? 'page' : undefined} to="?view=attendance">Attendance</Link>
      </nav>
      {sanctions ? (
        <SanctionAnalytics key={scopeKey} orgId={profile.org_id} />
      ) : (
        <AttendanceAnalyticsView
          key={scopeKey}
          orgId={profile.org_id}
          actorId={profile.id}
          canReport={canReport}
          representative={representative}
        />
      )}
    </div>
  )
}
