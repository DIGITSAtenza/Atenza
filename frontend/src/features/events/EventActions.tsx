import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { invalidateStudentEvents } from '../../lib/studentEvents'
import { notifyOrgFeedInvalidation } from '../../lib/orgFeed'
import type { AttendanceEvent } from '../../lib/types'
import Modal from '../../components/Modal'
import { manilaDate } from '../../lib/attendanceDate'
import { actionsFor } from './lifecycle'
import type { EventLifecycleStatus } from './lifecycle'

interface Props {
  event: Pick<AttendanceEvent, 'event_id' | 'event_name' | 'event_date' | 'status'>
  orgId: number
  onRefresh: (conflict?: string) => void
}

export default function EventActions(props: Props) {
  const { orgId, event } = props
  return <EventControls key={`${orgId}:${event.event_id}:${event.status}`} {...props} />
}

function EventControls({ event, orgId, onRefresh }: Props) {
  const actions = actionsFor(event, manilaDate())
  const labels = {
    active: 'Start event', completed: 'Complete event', cancelled: 'Cancel event',
    upcoming: event.status === 'completed' ? 'Reopen event' : 'Restore event',
  }
  const [action, setAction] = useState<EventLifecycleStatus | null>(null)
  const requiresReason = action === 'cancelled' || action === 'upcoming'
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  if (!actions.length) { return null }

  function dismiss() {
    if (pending.current) { return }
    setAction(null)
    setReason('')
    setError('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!action || pending.current) { return }
    const cleanReason = reason.trim()
    if (requiresReason && !cleanReason) {
      setError('Enter a reason to continue.')
      return
    }
    pending.current = true
    setSaving(true)
    setError('')
    try {
      const { data, error: rpcError } = await supabase.rpc('transition_event', {
        p_org: orgId,
        p_event_id: event.event_id,
        p_expected_status: event.status ?? 'upcoming',
        p_status: action,
        p_reason: cleanReason || null,
      }).single<{ event_id: string; org_id: number; status: string }>()
      if (rpcError) {
        if (rpcError.code === '40001' || /stale|conflict|status.*changed|changed.*status/i.test(rpcError.message)) {
          invalidateStudentEvents()
          setAction(null)
          onRefresh('Another administrator changed the event. Review its latest status before trying again.')
        } else {
          setError(`${rpcError.message} Refresh and check the event before retrying.`)
        }
        return
      }
      const row = data
      if (row?.event_id !== event.event_id || row.org_id !== orgId || row.status !== action) {
        setError('The event changed or could not be confirmed. Refresh the event list and try again.')
        return
      }
      invalidateStudentEvents()
      notifyOrgFeedInvalidation()
      setAction(null)
      setReason('')
      onRefresh()
    } catch {
      setError('Could not confirm this update. Refresh and check the event before retrying.')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  return <>
    <div className="event-actions" aria-label={`Actions for ${event.event_name}`}>
      {actions.map(item => <button key={item} type="button" className="btn btn-ghost"
        onClick={() => { setAction(item); setReason(''); setError('') }}>{labels[item]}</button>)}
    </div>
    {action && <Modal titleId="eventActionTitle" dismiss={dismiss}>
      <div className="modal-content">
        <div className="modal-head"><h2 id="eventActionTitle">{labels[action]}</h2></div>
        <div className="modal-body">
          <p>Change “{event.event_name}” to {action}?</p>
          <form noValidate onSubmit={e => void submit(e)} aria-busy={saving}>
            {requiresReason && <div className="form-group">
              <label htmlFor="eventActionReason">Reason *</label>
              <textarea id="eventActionReason" required maxLength={1000} rows={3} disabled={saving} value={reason}
                aria-invalid={Boolean(error)} aria-describedby={error ? 'eventActionError' : undefined}
                onChange={e => { setReason(e.target.value); setError('') }} />
            </div>}
            {error && <p id="eventActionError" role="alert" className="flash-message flash-danger">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={dismiss}>Back</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Confirm'}</button>
            </div>
          </form>
        </div>
      </div>
    </Modal>}
  </>
}
