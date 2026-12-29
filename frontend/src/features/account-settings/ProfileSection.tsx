import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ActionFeedback } from '../../components/ActionFeedback'
import { useOperation } from './useAccountSettings'
import { fullName } from '../../lib/types'
import { normalizeContact } from './validation'
import { updateProfile } from './profile'

export function ProfileSection() {
  const { profile, user, roles, refreshProfile } = useAuth()
  const [draft, setDraft] = useState<string>()
  const { run, busy, notice, error, clear } = useOperation()
  if (!profile) { return null }
  const contact = draft ?? profile.contact ?? ''
  function submit() {
    if (!profile) { return }
    void run(async () => {
      const value = normalizeContact(contact)
      await updateProfile(profile, 'contact', value)
      setDraft(value ?? '')
      const refreshed = await refreshProfile(true)
      if (!refreshed || refreshed.contact !== value) { return 'Contact saved. Refresh to see the latest profile.' }
      setDraft(undefined)
      return 'Contact saved.'
    })
  }
  return (
    <>
      <div className="settings-card">
        <h2>Contact information</h2>
        <ActionFeedback error={error} notice={notice} />
        <form className="settings-form" onSubmit={event => { event.preventDefault(); submit() }}>
          <div className="form-group">
            <label htmlFor="email">Sign-in email</label>
            <input id="email" readOnly value={user?.email ?? ''} />
          </div>
          <div className="form-group">
            <label htmlFor="contact">Mobile number (optional)</label>
            <input id="contact" type="tel" autoComplete="tel" value={contact} disabled={busy}
              aria-describedby="contact-help" onChange={event => { clear(); setDraft(event.target.value) }} />
            <small id="contact-help">Use 09171234567 or +639171234567. Leave blank to remove.</small>
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy || draft === undefined}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </div>
        <div className="settings-card">
          <h2>Profile information</h2>
          <div className="profile-info">
            <div className="profile-row">
              <span className="profile-label">Student ID:</span>
              <span className="profile-value">{profile?.student_id}</span>
            </div>
            <div className="profile-row">
              <span className="profile-label">Name:</span>
              <span className="profile-value">{fullName(profile)}</span>
            </div>
            <div className="profile-row">
              <span className="profile-label">Section:</span>
              <span className="profile-value">{profile?.section}</span>
            </div>
            <div className="profile-row">
              <span className="profile-label">Year Level:</span>
              <span className="profile-value">{profile?.year_level}</span>
            </div>
            <div className="profile-row">
              <span className="profile-label">Gender:</span>
              <span className="profile-value">{profile?.gender}</span>
            </div>
            <div className="profile-row">
              <span className="profile-label">Organization ID:</span>
              <span className="profile-value">{profile.org_id}</span>
            </div>
            <div className="profile-row">
              <span className="profile-label">Roles:</span>
              <span className="profile-value">{roles.length ? roles.join(', ') : 'None'}</span>
            </div>
          </div>
        </div>
    </>
  )
}
