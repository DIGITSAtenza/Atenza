import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ActionFeedback } from '../../components/ActionFeedback'
import { useOperation } from './useAccountSettings'
import { Link } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { changePassword } from './passwords'
import { minimumPasswordLength } from './validation'

type PwdField = 'current' | 'next' | 'confirm'

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  minLength,
  shown,
  onToggle,
  showLabel,
  hideLabel,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  minLength?: number
  shown: boolean
  onToggle: () => void
  showLabel: string
  hideLabel: string
}) {
  return (
    <div className="password-field">
      <input
        type={shown ? 'text' : 'password'}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        minLength={minLength}
        autoComplete={autoComplete}
        required
      />
      <button
        type="button"
        className="password-field__toggle"
        onClick={onToggle}
        aria-label={shown ? hideLabel : showLabel}
      >
        {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </button>
    </div>
  )
}

export function SecuritySection() {
  const { user, recovery, finishRecovery, signOut } = useAuth()
  const { run, busy: loading, error, notice } = useOperation()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState<Record<PwdField, boolean>>({ current: false, next: false, confirm: false })
  function toggle(field: PwdField) {
    setShow((s) => ({ ...s, [field]: !s[field] }))
  }

  const providers = user?.identities?.map(identity => identity.provider) ?? []
  const googleOnly = providers.includes('google') && !providers.includes('email')

  async function cancelRecovery() {
    const error = await signOut()
    if (error) { throw Error(error) }
    return ''
  }

  function submit() {
    if (!user?.email) { return }
    const { email, id } = user
    void run(async () => {
      await changePassword(id, next, confirm, recovery ? undefined : { email, current })
      setCurrent('')
      setNext('')
      setConfirm('')
      setShow({ current: false, next: false, confirm: false })
      if (recovery) { await finishRecovery() }
      return 'Password updated successfully.'
    })
  }

  return (
    <>
      <h2>{recovery ? 'Choose a new password' : 'Change password'}</h2>
      <ActionFeedback error={error} notice={notice} />
      {googleOnly && !recovery && (
        <p>Signed in with Google? If you have no password, <Link to="/reset-password">request a password setup link</Link>.</p>
      )}
      <form className="settings-form" onSubmit={event => { event.preventDefault(); submit() }}>
        <fieldset className="m-0 grid min-w-0 gap-3 border-none p-0" disabled={loading}>
            {!recovery && (
              <div className="form-group">
                <label htmlFor="current_password">Current Password</label>
                <PasswordInput
                  id="current_password"
                  value={current}
                  onChange={setCurrent}
                  autoComplete="current-password"
                  shown={show.current}
                  onToggle={() => toggle('current')}
                  showLabel="Show current password"
                  hideLabel="Hide current password"
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="new_password">New Password</label>
              <PasswordInput
                id="new_password"
                value={next}
                onChange={setNext}
                minLength={minimumPasswordLength}
                autoComplete="new-password"
                shown={show.next}
                onToggle={() => toggle('next')}
                showLabel="Show new password"
                hideLabel="Hide new password"
              />
              <small>Minimum {minimumPasswordLength} characters</small>
            </div>

            <div className="form-group">
              <label htmlFor="confirm_password">Confirm New Password</label>
              <PasswordInput
                id="confirm_password"
                value={confirm}
                onChange={setConfirm}
                autoComplete="new-password"
                shown={show.confirm}
                onToggle={() => toggle('confirm')}
                showLabel="Show password confirmation"
                hideLabel="Hide password confirmation"
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Updating…' : recovery ? 'Set New Password' : 'Update Password'}
            </button>
            {recovery && (
              <button type="button" className="btn btn-ghost" onClick={() => void run(cancelRecovery)}>
                Cancel and sign out
              </button>
            )}
        </fieldset>
      </form>
    </>
  )
}
