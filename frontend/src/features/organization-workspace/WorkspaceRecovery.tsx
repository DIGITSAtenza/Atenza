import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { OrganizationSwitcher } from './OrganizationSwitcher'

export function WorkspaceRecovery({ message, checking, choose, retry }: {
  message: string; checking: boolean; choose: boolean; retry: () => void
}) {
  const { signOut, profile } = useAuth()
  const [error, setError] = useState<string | null>(null)
  return (
    <main className="empty-state">
      <h1>{checking ? 'Updating workspace' : 'Organization access'}</h1>
      <p role={checking ? 'status' : 'alert'}>{message}</p>
      {choose && <OrganizationSwitcher />}
      {choose && !profile?.workspaces?.some(row => row.is_active) && (
        <p>Ask an administrator to restore your membership or activate your organization.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {!checking && (
        <div className="action-buttons">
          <button type="button" className="btn btn-primary" onClick={retry}>Retry verification</button>
          <button type="button" className="btn btn-ghost" onClick={() => void signOut().then(setError)}>Sign out</button>
        </div>
      )}
    </main>
  )
}
