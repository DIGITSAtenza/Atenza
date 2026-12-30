import type { FormEvent } from 'react'
import { X } from 'lucide-react'
import Modal from '../../components/Modal'
import { MAX_MESSAGE_LENGTH, MAX_TITLE_LENGTH } from './model'
import type {
  AnnouncementDraft,
  AnnouncementEventOption,
  AnnouncementPriority,
} from './model'

interface Props {
  draft: AnnouncementDraft
  events: AnnouncementEventOption[]
  eventsError: string | null
  error: string | null
  saving: boolean
  onChange: (patch: Partial<AnnouncementDraft>) => void
  onSubmit: () => Promise<boolean>
  onClose: () => void
  onRetryEvents: () => void
}

export default function AnnouncementComposer({
  draft,
  events,
  eventsError,
  error,
  saving,
  onChange,
  onSubmit,
  onClose,
  onRetryEvents,
}: Props) {
  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void onSubmit()
  }

  return (
    <Modal id="annModal" titleId="announcementTitle" dismiss={onClose}>
      <div className="modal-content">
        <div className="modal-head">
          <h2 id="announcementTitle">New announcement</h2>
          <button
            className="close"
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="modal-body">
          {eventsError && (
            <div className="flash-message flash-danger" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span>{eventsError}</span>
              <button className="btn btn-sm btn-ghost" type="button" onClick={onRetryEvents}>
                Retry
              </button>
            </div>
          )}
          {error && (
            <div className="flash-message flash-danger" role="alert">
              {error}
            </div>
          )}
          <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="annEvent">Event *</label>
              <select
                id="annEvent"
                value={draft.event_id}
                onChange={(e) => onChange({ event_id: e.target.value })}
                disabled={saving}
                required
              >
                <option value="">-- Select Event --</option>
                {events.map((ev) => (
                  <option key={ev.event_id} value={ev.event_id}>
                    {ev.event_name} — {ev.event_date}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="annTitle">Title *</label>
              <input
                id="annTitle"
                maxLength={MAX_TITLE_LENGTH}
                placeholder="e.g., Venue changed to Room 401"
                value={draft.title}
                onChange={(e) => onChange({ title: e.target.value })}
                disabled={saving}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="annMsg">Message</label>
              <textarea
                id="annMsg"
                rows={3}
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder="Details..."
                value={draft.message}
                onChange={(e) => onChange({ message: e.target.value })}
                disabled={saving}
              />
            </div>
            <div className="form-group">
              <label htmlFor="annPri">Priority</label>
              <select
                id="annPri"
                value={draft.priority}
                onChange={(e) => onChange({ priority: e.target.value as AnnouncementPriority })}
                disabled={saving}
              >
                <option value="normal">Normal</option>
                <option value="high">High — pushes immediately</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost" type="button" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving ? 'Publishing…' : 'Publish & Notify'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Modal>
  )
}
