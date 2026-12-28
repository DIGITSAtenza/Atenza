import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { X } from 'lucide-react'
import Modal from '../../components/Modal'
import { createEvent } from './createEvent'
import type { EventOwner } from './createEvent'
import { newEventDraft, sessions, times, validateEvent } from './draft'
import type { EventDraft, FormError } from './draft'

interface Props {
  owner: EventOwner
  open: boolean
  onDismiss: () => void
  onCreated: () => void
}

// Closing keeps this page's draft. A different creator or organization starts fresh.
export default function CreateEventDialog(props: Props) {
  return <EventEditor key={`${props.owner.id}:${props.owner.org_id}`} {...props} />
}

function EventEditor({ owner, open, onDismiss, onCreated }: Props) {
  const [draft, setDraft] = useState<EventDraft | null>(null)
  const [error, setError] = useState<FormError | null>(null)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const alert = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => () => { pending.current = false }, [])
  useLayoutEffect(() => {
    if (!error) { return }
    const input = form.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')
    const target = input ?? alert.current
    target?.focus()
  }, [error])

  if (!open) { return null }
  const values = draft ?? newEventDraft()

  function change(patch: Partial<EventDraft>) {
    setDraft({ ...values, ...patch })
    setError(null)
  }

  function dismiss() {
    if (pending.current) { return }
    setError(null)
    onDismiss()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current) { return }
    const invalid = validateEvent(values)
    if (invalid) {
      setError(invalid)
      return
    }
    pending.current = true
    setSaving(true)
    setError(null)
    const failure = await createEvent(values, owner)
    if (!pending.current) { return }
    pending.current = false
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    setDraft(null)
    onDismiss()
    onCreated()
  }

  function fieldError(field: keyof EventDraft) {
    return error?.field === field && (
      <div id="eventFieldError" role="alert" className="flash-message flash-danger">{error.message}</div>
    )
  }

  function fieldProps(field: keyof EventDraft) {
    return {
      name: field,
      disabled: saving,
      'aria-invalid': error?.field === field,
      'aria-describedby': error?.field === field ? 'eventFieldError' : undefined,
    }
  }

  return (
    <Modal id="createEventModal" titleId="createEventTitle" dismiss={dismiss}>
      <div className="modal-content modal-large">
        <div className="modal-head">
          <h2 id="createEventTitle">Create event</h2>
          <button type="button" className="close" aria-label="Close" disabled={saving} onClick={dismiss}><X /></button>
        </div>
        <div className="modal-body">
          <form ref={form} noValidate onSubmit={event => void submit(event)} aria-busy={saving}>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="eventName">Event name *</label>
                <input id="eventName" {...fieldProps('event_name')} required placeholder="e.g., General Assembly"
                  value={values.event_name} onChange={e => change({ event_name: e.target.value })} />
                {fieldError('event_name')}
              </div>
              <div className="form-group">
                <label htmlFor="eventDate">Event date (PHT) *</label>
                <input id="eventDate" {...fieldProps('event_date')} type="date" required
                  value={values.event_date} onChange={e => change({ event_date: e.target.value })} />
                {fieldError('event_date')}
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="eventVenue">Venue</label>
              <input id="eventVenue" disabled={saving} placeholder="e.g., Room 301"
                value={values.venue} onChange={e => change({ venue: e.target.value })} />
            </div>
            <div className="form-group">
              <label htmlFor="eventDescription">Description</label>
              <textarea id="eventDescription" rows={2} disabled={saving} placeholder="Event details…"
                value={values.description} onChange={e => change({ description: e.target.value })} />
            </div>
            <hr className="divider" />
            <h3>Attendance sessions</h3>
            <p className="small muted">Enable at least one session. All times use Philippine time.</p>
            {sessions.map(session => {
              const enabled = `has_${session}` as const
              const title = session === 'am' ? 'Morning' : 'Afternoon'
              return (
                <div className="form-section" key={session} role="group" aria-label={title}>
                  <label className="check-label">
                    <input type="checkbox" {...fieldProps(enabled)} checked={values[enabled]}
                      onChange={e => change({ [enabled]: e.target.checked })} />
                    {title} session
                  </label>
                  {fieldError(enabled)}
                  {values[enabled] && (
                    <div className="form-row">
                      {times.map(([key, label]) => {
                        const field = `${session}_${key}` as const
                        return (
                          <div className="form-group" key={field}>
                            <label htmlFor={field}>{label}</label>
                            <input id={field} type="time" {...fieldProps(field)} required
                              value={values[field]} onChange={e => change({ [field]: e.target.value })} />
                            {fieldError(field)}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
            {error && !error.field && (
              <div ref={alert} tabIndex={-1} role="alert" className="flash-message flash-danger">{error.message}</div>
            )}
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={dismiss}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Creating…' : 'Create event'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Modal>
  )
}
