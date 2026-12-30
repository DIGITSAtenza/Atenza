import { useSyncExternalStore } from 'react'
import { useAuth } from '../../context/AuthContext'
import { onNetworkChange } from '../../lib/offline'
import { activeWorkspace } from './model'
import { useWorkspace } from './context'

const online = () => navigator.onLine

export function OrganizationSwitcher() {
  const { profile, roles } = useAuth()
  const select = useWorkspace()
  const connected = useSyncExternalStore(onNetworkChange, online)
  const rows = profile?.workspaces ?? []
  const current = activeWorkspace(rows)
  const role = current?.is_admin ? 'Administrator' : roles.join(', ') || 'Member'
  if (!rows.length) { return null }
  return (
    <div className="campus-org-switch">
      {current && <span>{current.name} · {role}</span>}
      {(!current || rows.length > 1) && (
        <label>
          Switch organization
          <select value={current?.id ?? ''} disabled={!connected}
            onChange={event => select(Number(event.target.value))}>
            {!current && <option value="" disabled>Choose an organization</option>}
            {rows.map(row => (
              <option key={row.id} value={row.id} disabled={!row.is_active}>
                {row.name} · {row.current ? role : row.is_admin ? 'Administrator' : 'Member'}
                {!row.is_active ? ' · Inactive' : row.current ? ' · Current' : ''}
              </option>
            ))}
          </select>
          {!connected && <small>Reconnect to switch organizations.</small>}
        </label>
      )}
    </div>
  )
}
