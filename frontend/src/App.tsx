import { WorkspaceProvider } from './features/organization-workspace/WorkspaceProvider'
import { Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ScanSyncProvider } from './context/ScanSync'
import { NotificationProvider } from './features/notifications/NotificationProvider'
import RouteGuard, { AdminGuard, LoadingPage, ManagementGuard, OfficerGuard } from './components/RouteGuard'
import Layout from './components/Layout'
import RouteTitle from './components/RouteTitle'
import { FINANCE_ENABLED } from './lib/features'

const LandingPage = lazy(() => import('./views/LandingPage'))
const ResetPasswordPage = lazy(() => import('./views/ResetPasswordPage'))
const LoginPage = lazy(() => import('./views/LoginPage'))
const SignInPage = lazy(() => import('./views/SignInPage'))
const RegisterPage = lazy(() => import('./views/RegisterPage'))
const LinkProfilePage = lazy(() => import('./views/LinkProfilePage'))
const DashboardPage = lazy(() => import('./views/DashboardPage'))
const FinancePage = lazy(() => import('./views/FinancePage'))
const LedgerPage = lazy(() => import('./views/LedgerPage'))
const SettingsPage = lazy(() => import('./views/SettingsPage'))
const AdminPage = lazy(() => import('./views/AdminPage'))
const OfficerPage = lazy(() => import('./views/OfficerPage'))
const EventsPage = lazy(() => import('./views/EventsPage'))
const EventDetailPage = lazy(() => import('./views/EventDetailPage'))
const ScanPage = lazy(() => import('./views/ScanPage'))
const MyQrPage = lazy(() => import('./views/MyQrPage'))
const NotificationsPage = lazy(() => import('./views/NotificationsPage'))
const AnnouncementsPage = lazy(() => import('./views/AnnouncementsPage'))
const AnalyticsPage = lazy(() => import('./views/AnalyticsPage'))
const OfflinePage = lazy(() => import('./views/OfflinePage'))
const ReadinessPage = lazy(() => import('./features/release-readiness/ReadinessPage'))
const SuperAdminPage = lazy(() => import('./views/SuperAdminPage'))
const SuperAdminOrgPage = lazy(() => import('./views/SuperAdminOrgPage'))
const SanctionsPage = lazy(() => import('./views/SanctionsPage'))
const ArchivePage = lazy(() => import('./views/ArchivePage'))
const BulkImportPage = lazy(() => import('./views/BulkImportPage'))

// Let RouteGuard handle profile hydration and onboarding for every sign-in provider.
function HomeRoute() {
  const { session, loading } = useAuth()
  if (loading) {
    return <LoadingPage />
  }
  if (!session) {
    return <LandingPage />
  }
  return (
    <RouteGuard>
      <Layout>
        <DashboardPage />
      </Layout>
    </RouteGuard>
  )
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <SessionRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}

function SessionRoutes() {
  const { recovery, resetStatus } = useAuth()
  if (recovery || resetStatus === 'retry' || resetStatus === 'signing-out') {
    return (
      <Suspense fallback={<LoadingPage />}>
        <RouteTitle />
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="*" element={<Navigate to="/reset-password" replace />} />
        </Routes>
      </Suspense>
    )
  }
  return (
    <WorkspaceProvider>
      <ScanSyncProvider>
        <NotificationProvider>
          <AppRouter />
        </NotificationProvider>
      </ScanSyncProvider>
    </WorkspaceProvider>
  )
}

function AppRouter() {
  return (
    <>
      <RouteTitle />
      <Suspense fallback={<LoadingPage />}>
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          {FINANCE_ENABLED && (
            <>
              {(import.meta.env.DEV || import.meta.env.PUBLIC_STAGING === 'true') && (
                <Route path="/finance/test" element={<LedgerPage demo />} />
              )}
              <Route path="/finance/desk" element={<RouteGuard><Layout><LedgerPage /></Layout></RouteGuard>} />
              <Route path="/finance" element={<RouteGuard><Layout><FinancePage /></Layout></RouteGuard>} />
            </>
          )}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/register-email" element={<Navigate to="/register" replace />} />
          <Route path="/signin" element={<SignInPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/link-profile" element={<LinkProfilePage />} />
          <Route
            path="/settings"
            element={
              <RouteGuard>
                <Layout>
                  <SettingsPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/officer"
            element={
              <ManagementGuard>
                <Layout>
                  <OfficerPage />
                </Layout>
              </ManagementGuard>
            }
          />
          <Route
            path="/events"
            element={
              <RouteGuard>
                <Layout>
                  <EventsPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/events/:eventId"
            element={
              <RouteGuard>
                <Layout>
                  <EventDetailPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/scan"
            element={
              <OfficerGuard>
                <Layout>
                  <ScanPage />
                </Layout>
              </OfficerGuard>
            }
          />
          <Route
            path="/my-qr"
            element={
              <RouteGuard>
                <Layout>
                  <MyQrPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/generate-qr"
            element={
              <RouteGuard>
                <Layout>
                  <MyQrPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <AdminGuard>
                <Layout>
                  <AdminPage />
                </Layout>
              </AdminGuard>
            }
          />
          <Route
            path="/admin/officers"
            element={
              <AdminGuard>
                <Layout>
                  <AdminPage initialTab="officers" />
                </Layout>
              </AdminGuard>
            }
          />
          <Route
            path="/notifications"
            element={
              <RouteGuard>
                <Layout>
                  <NotificationsPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/announcements"
            element={
              <RouteGuard>
                <Layout>
                  <AnnouncementsPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/analytics"
            element={
              <RouteGuard>
                <Layout>
                  <AnalyticsPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/offline"
            element={
              <OfficerGuard>
                <Layout>
                  <OfflinePage />
                </Layout>
              </OfficerGuard>
            }
          />
          <Route
            path="/super-admin"
            element={
              <RouteGuard>
                <Layout>
                  <SuperAdminPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route path="/super-admin/readiness" element={<RouteGuard><Layout><ReadinessPage /></Layout></RouteGuard>} />
          <Route
            path="/super-admin/org/:orgId"
            element={
              <RouteGuard>
                <Layout>
                  <SuperAdminOrgPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/sanctions"
            element={
              <RouteGuard>
                <Layout>
                  <SanctionsPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/archive"
            element={
              <RouteGuard>
                <Layout>
                  <ArchivePage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/bulk-import"
            element={
              <RouteGuard>
                <Layout>
                  <BulkImportPage />
                </Layout>
              </RouteGuard>
            }
          />
          <Route
            path="/dashboard-picker"
            element={
              <RouteGuard>
                <Navigate to="/" replace />
              </RouteGuard>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  )
}

export default App
