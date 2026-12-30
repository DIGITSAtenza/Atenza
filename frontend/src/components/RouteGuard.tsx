import { Navigate, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../context/AuthContext'
import { canAccessAdminPanel, managementRedirect } from '../lib/types'

export function LoadingPage() {
  return <div className="loading-page" role="status"><span className="spinner" aria-hidden="true" />Loading…</div>
}

export function ProfileUnavailable() {
  const { scanner, refreshProfile, savedBeforeFailure } = useAuth()
  if (scanner && !savedBeforeFailure) {return <Navigate to="/scan" replace />}
  return <main className="empty-state">
    {savedBeforeFailure && <p role="status">Your changes were saved. Reconnect to refresh your profile.</p>}
    <p role="status">Cannot verify your profile. Reconnect to continue. Saved scans stay on this device.</p>
    <button type="button" className="btn btn-primary" onClick={() => void refreshProfile(savedBeforeFailure)}>Retry</button>
  </main>
}

export default function RouteGuard({ children }: { children: ReactNode }) {
  const { session, loading, profile, profileUnavailable, resetStatus, recovery } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingPage />
  }
  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }
  if (recovery || resetStatus === 'retry' || resetStatus === 'signing-out') {
    return <Navigate to="/reset-password" replace />
  }
  if (profileUnavailable) {return <ProfileUnavailable />}
  if (profile === null && session) {
    // Signed in to Supabase but no local profile yet.
    return <Navigate to="/link-profile" replace />
  }
  return <>{children}</>
}

export function AdminGuard({ children }: { children: ReactNode }) {
  const { profile, roles, session, loading } = useAuth()
  if (loading) {
    return <LoadingPage />
  }
  if (!session) {return <Navigate to="/login" replace />}
  if (!canAccessAdminPanel(profile, roles)) {return <Navigate to="/" replace />}
  return <>{children}</>
}

export function OfficerGuard({ children }: { children: ReactNode }) {
  const { scanner, session, loading, profileUnavailable } = useAuth()
  if (loading) {
    return <LoadingPage />
  }
  if (!session) {return <Navigate to="/login" replace />}
  if (!scanner && profileUnavailable) {return <ProfileUnavailable />}
  if (!scanner || scanner.auth_user_id !== session.user.id) {return <Navigate to="/" replace />}
  return <>{children}</>
}

export function ManagementGuard({ children }: { children: ReactNode }) {
  const { session, loading, profile, roles, profileUnavailable } = useAuth()
  const location = useLocation()

  if (loading) {
    return <LoadingPage />
  }
  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }
  if (profileUnavailable) {
    return <ProfileUnavailable />
  }
  if (profile === null) {
    return <Navigate to="/link-profile" replace />
  }
  const redirect = managementRedirect(profile, roles)
  if (redirect) {
    return <Navigate to={redirect} replace />
  }
  return <>{children}</>
}
