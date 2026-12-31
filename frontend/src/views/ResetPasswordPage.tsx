import { useState } from 'react'
import { Link } from 'react-router-dom'
import PublicLayout from '../components/PublicLayout'
import { useAuth } from '../context/AuthContext'
import { ActionFeedback } from '../components/ActionFeedback'
import { SecuritySection } from '../features/account-settings/SecuritySection'
import { requestReset } from '../features/account-settings/passwords'
import { useOperation } from '../features/account-settings/useAccountSettings'

export default function ResetPasswordPage() {
  const { recovery, user, resetStatus, finishRecovery } = useAuth()
  const [newRequest, setNewRequest] = useState(false)
  const showAccountLinks = !recovery && (resetStatus === 'idle' || resetStatus === 'done')
  return (
    <PublicLayout showAccountLinks={showAccountLinks}>
      <div className="auth-container reset-page">
        <div className="auth-card" style={{ maxWidth: 520 }}>
          <h1>Reset password</h1>
          {recovery && user ? <SecuritySection key={user.id} /> : resetStatus === 'idle' || (newRequest && resetStatus === 'done') ? (
            <RequestForm key={user?.id} />
          ) : resetStatus === 'retry' ? (
            <>
              <p role="alert">Password updated, but sign-out failed. Reconnect and retry sign-out.</p>
              <button type="button" className="btn btn-primary" onClick={() => void finishRecovery()}>Retry sign-out</button>
            </>
          ) : <p role="status">{resetStatus === 'done' ? 'Password updated. Sign in with your new password.' : 'Signing out…'}</p>}
          {!newRequest && resetStatus === 'done' && (
            <button type="button" className="btn btn-ghost" onClick={() => setNewRequest(true)}>Request another reset link</button>
          )}
          {showAccountLinks && <div className="action-buttons">
            <Link to="/login" className="btn btn-ghost">Sign in</Link>
            <Link to="/register" className="btn btn-ghost">Create account</Link>
          </div>}
        </div>
      </div>
    </PublicLayout>
  )
}

function RequestForm() {
  const [email, setEmail] = useState('')
  const { busy, error, notice, run } = useOperation()
  const expired = /(?:[?#&])error(?:_code)?=/.test(window.location.search + window.location.hash)
  return (
    <>
      <p>{expired ? 'This link is invalid or expired. Request a new link.' : 'Enter your sign-in email to request a reset link.'}</p>
      <ActionFeedback error={error} notice={notice} />
      <form className="auth-form" onSubmit={event => { event.preventDefault(); void run(() => requestReset(email)) }}>
        <div className="form-group">
          <label htmlFor="reset-email">Sign-in email</label>
          <input id="reset-email" type="email" required autoComplete="email" disabled={busy}
            value={email} onChange={event => setEmail(event.target.value)} />
        </div>
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
    </>
  )
}
