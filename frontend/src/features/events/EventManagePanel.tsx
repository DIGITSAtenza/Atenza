import Modal from '../../components/Modal'
import type { AttendanceEvent } from '../../lib/types'
import EventActions from './EventActions'

interface Props {
  event: AttendanceEvent
  orgId: number
  savingMode: boolean
  deleting: boolean
  confirmDeleteOpen: boolean
  onChangeMode: (verify: boolean) => void
  onLifecycleRefresh: (conflict?: string) => void
  onRequestDelete: () => void
  onCancelDelete: () => void
  onConfirmDelete: () => void
}

export default function EventManagePanel({
  event,
  orgId,
  savingMode,
  deleting,
  confirmDeleteOpen,
  onChangeMode,
  onLifecycleRefresh,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: Props) {
  return (
    <>
      <details className="home-paper">
        <summary>Manage event</summary>
        {typeof event.verify_identity === 'boolean' && (
          <label>
            Attendance mode
            <select
              disabled={savingMode || deleting}
              value={event.verify_identity ? 'verify' : 'fast'}
              onChange={(e) => onChangeMode(e.target.value === 'verify')}
            >
              <option value="fast">Fast · record on scan</option>
              <option value="verify">Verification · confirm each ID</option>
            </select>
            <small>
              Ask active stations to refresh after a change. Unconfirmed scans cannot sync in verification mode.
            </small>
          </label>
        )}
        {!deleting && (
          <EventActions
            event={event}
            orgId={orgId}
            onRefresh={onLifecycleRefresh}
          />
        )}
        <button
          type="button"
          className="btn btn-danger"
          onClick={onRequestDelete}
          disabled={deleting || savingMode}
        >
          {deleting ? 'Deleting…' : 'Delete event'}
        </button>
      </details>

      {confirmDeleteOpen && (
        <Modal titleId="deleteEventTitle" dismiss={onCancelDelete}>
          <div className="modal-content case-list">
            <h2 id="deleteEventTitle">Delete event permanently?</h2>
            <p>
              <strong>{event.event_name}</strong> ({event.event_id})
            </p>
            <p>
              This permanently deletes this event and all of its attendance records. This action cannot be undone.
            </p>
            <p className="small muted">
              Events with financial or sanction history are protected and cannot be deleted.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onCancelDelete}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={onConfirmDelete}
                disabled={deleting}
              >
                {deleting ? 'Deleting…' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
