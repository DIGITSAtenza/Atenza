import { useLayoutEffect, useRef, useState } from 'react'
import Modal from '../../components/Modal'
import { ActionFeedback } from '../../components/ActionFeedback'
import { useAuth } from '../../context/AuthContext'
import { fullName } from '../../lib/types'
import { preparePhoto } from './photos'
import { updateProfile } from './profile'
import { useOperation } from './useAccountSettings'

export function PhotoSection() {
  const { profile, refreshProfile } = useAuth()
  const { busy, error, notice, run, clear, setError } = useOperation()
  const [draft, setDraft] = useState<string>()
  const [processing, setProcessing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const version = useRef(0)
  useLayoutEffect(() => {
    const requests = version
    return () => { requests.current++ }
  }, [])
  const photo = draft ?? profile?.photo
  const initials = ((profile?.first_name?.[0] ?? '') + (profile?.last_name?.[0] ?? '')).toUpperCase()

  async function choose(file: File) {
    const request = ++version.current
    clear()
    setProcessing(true)
    setDraft(undefined)
    try {
      const preview = await preparePhoto(file)
      if (request === version.current) { setDraft(preview) }
    } catch (error_) {
      if (request === version.current) {
        setError(error_ instanceof Error && error_.name === 'Error' ? error_.message : 'Unable to prepare this image.')
      }
    } finally {
      if (request === version.current) { setProcessing(false) }
    }
  }

  function save(value: string | null) {
    setRemoving(false)
    if (!profile || processing) { return }
    void run(async () => {
      await updateProfile(profile, 'photo', value)
      setDraft(value ?? '')
      const refreshed = await refreshProfile(true)
      if (!refreshed || refreshed.photo !== value) { return 'Photo updated. Refresh to see the latest profile.' }
      setDraft(undefined)
      return value ? 'Profile photo saved.' : 'Profile photo removed.'
    })
  }

  return (
    <>
      <h2>Profile photo</h2>
      <ActionFeedback error={error} notice={notice} pending={processing ? 'Preparing photo…' : undefined} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 14 }}>
            <div className="profile-photo" id="photoPreviewWrap">
              {photo ? (
                <img
                  src={photo}
                  alt="Profile Photo"
                  style={{ width: 96, height: 96, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--gold)' }}
                />
              ) : (
                <div
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: '50%',
                    background: 'var(--maroon)',
                    color: 'var(--gold)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 28,
                    border: '2px solid var(--gold)',
                  }}
                >
                  {initials}
                </div>
              )}
            </div>
            <div className="small muted" id="photoPreviewName" style={{ lineHeight: 1.5 }}>
              {fullName(profile)}<br />
              {profile?.student_id}
            </div>
          </div>

      <div className="settings-form">
        <label htmlFor="photo">Choose a JPEG, PNG or WebP photo up to 2.5 MB</label>
        <input type="file" id="photo" accept="image/jpeg,image/png,image/webp" disabled={busy}
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) { void choose(file) }
          }} />
        <div className="action-buttons">
          {draft && <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => save(draft)}>Save photo</button>}
          {(draft || processing) && <button type="button" className="btn btn-ghost" disabled={busy}
            onClick={() => { version.current++; setProcessing(false); setDraft(undefined); clear() }}>Cancel</button>}
          {profile?.photo && !draft && !processing && <button type="button" className="btn btn-ghost"
            disabled={busy} onClick={() => setRemoving(true)}>Remove photo</button>}
        </div>
      </div>
      {removing && (
        <Modal titleId="remove-title" dismiss={() => setRemoving(false)}>
          <div className="modal-content case-list">
            <h2 id="remove-title">Remove your profile photo?</h2>
            <p>Your initials will appear instead.</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setRemoving(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={() => save(null)}>Remove photo</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
