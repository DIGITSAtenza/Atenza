import { Fragment, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '../../components/Modal'
import { useAuth } from '../../context/AuthContext'
import { WorkspaceContext } from './context'
import { workspaceSession } from './session'
import { activeWorkspace } from './model'
import { WorkspaceRecovery } from './WorkspaceRecovery'

function WorkspaceNotice({ message }: { message: string }) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 7000)
    return () => clearTimeout(timer)
  }, [])
  return visible ? <div className="campus-toast workspace-notice" role="status">{message}</div> : null
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, recovery, resetStatus } = useAuth()
  if (!user?.id || recovery || resetStatus === 'retry' || resetStatus === 'signing-out') { return children }
  return <SessionWorkspace key={user.id} account={user.id}>{children}</SessionWorkspace>
}

function SessionWorkspace({ children, account }: { children: ReactNode; account: string }) {
  const { profile, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState<number>()
  const [warning, setWarning] = useState('')
  const [session] = useState(() => workspaceSession(account))
  const { store } = session
  const state = useSyncExternalStore(store.subscribe, store.snapshot)

  useLayoutEffect(() => {
    session.bind({ refresh: refreshProfile, home() {
      setPending(undefined)
      setWarning('')
      void navigate('/', { replace: true })
    } })
  }, [session, refreshProfile, navigate])
  useLayoutEffect(() => session.start(), [session])

  const rows = profile?.workspaces
  const target = rows?.find(row => row.id === pending && !row.current && row.is_active)
  function select(id: number, discard = false) {
    const row = rows?.find(item => item.id === id && item.is_active && !item.current)
    if (!row || !navigator.onLine) { return }
    setWarning('')
    if (!discard && session.dirty()) { setPending(id); return }
    void session.request(async () => {
      if (!discard && session.dirty()) { setPending(id); return }
      await store.select(row)
    }, () => setWarning('Another tab has unsaved changes or a switch in progress. Check that tab before switching.'))
  }

  const unavailable = rows !== undefined && !activeWorkspace(rows)
  return (
    <WorkspaceContext.Provider value={select}>
      {warning && state.phase === 'ready' && (
        <Modal titleId="workspace-warning" dismiss={() => setWarning('')}>
          <div className="modal-content case-list">
            <h2 id="workspace-warning">Switch paused</h2>
            <p>{warning}</p>
            <button type="button" className="btn btn-primary" onClick={() => setWarning('')}>Close</button>
          </div>
        </Modal>
      )}
      {state.phase !== 'ready' || unavailable ? (
        <WorkspaceRecovery checking={state.phase === 'checking'} choose={state.phase === 'ready'}
          message={state.phase === 'ready' ? 'Your active organization is unavailable. Choose another workspace or retry.' : state.message}
          retry={() => void store.retry()} />
      ) : (
        <Fragment key={profile?.id + ':' + profile?.org_id}>
          {state.message && <WorkspaceNotice message={state.message} />}
          {children}
          {target && (
            <Modal titleId="workspace-discard" dismiss={() => setPending(undefined)}>
              <div className="modal-content case-list">
                <h2 id="workspace-discard">Switch to {target.name}?</h2>
                <p>Unsaved changes will be discarded. Offline scans will stay with the original organization.</p>
                <div className="modal-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => setPending(undefined)}>Cancel</button>
                  <button type="button" className="btn btn-primary" onClick={() => {
                    setPending(undefined)
                    select(target.id, true)
                  }}>Discard and switch</button>
                </div>
              </div>
            </Modal>
          )}
        </Fragment>
      )}
    </WorkspaceContext.Provider>
  )
}
