import { manilaDate } from '../../lib/attendanceDate'

export const sessions = ['am', 'pm'] as const
export const times = [
  ['timein_start', 'Time-in starts'],
  ['timein_cutoff', 'Time-in cutoff'],
  ['timeout_start', 'Time-out starts'],
  ['timeout_cutoff', 'Time-out cutoff'],
] as const

const defaults = {
  am_timein_start: '08:00',
  am_timein_cutoff: '09:00',
  am_timeout_start: '11:30',
  am_timeout_cutoff: '12:30',
  pm_timein_start: '13:00',
  pm_timein_cutoff: '14:00',
  pm_timeout_start: '16:30',
  pm_timeout_cutoff: '17:30',
}

export function newEventDraft() {
  return {
    event_name: '', event_date: manilaDate(), venue: '', description: '',
    has_am: true, has_pm: false, ...defaults,
  }
}

export type EventDraft = ReturnType<typeof newEventDraft>
export interface FormError {
  field?: keyof EventDraft
  message: string
}

export function validateEvent(draft: EventDraft): FormError | null {
  if (!draft.event_name.trim()) { return { field: 'event_name', message: 'Enter an event name.' } }
  if (!draft.event_date) { return { field: 'event_date', message: 'Choose an event date.' } }
  if (!draft.has_am && !draft.has_pm) {
    return { field: 'has_am', message: 'Enable a morning or afternoon session.' }
  }
  for (const session of sessions) {
    if (!draft[`has_${session}`]) { continue }
    let previous = ''
    for (const [key, label] of times) {
      const field = `${session}_${key}` as const
      const time = draft[field]
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        return { field, message: `Enter a valid time for “${label}” in the ${session.toUpperCase()} session.` }
      }
      if (session === 'pm' && key === 'timein_start' && draft.has_am && time <= draft.am_timeout_cutoff) {
        return { field, message: `Start PM time-in after the AM time-out cutoff (${draft.am_timeout_cutoff}).` }
      }
      if (time <= previous) {
        return { field, message: `Choose a time after ${previous} for “${label}” in the ${session.toUpperCase()} session.` }
      }
      previous = time
    }
  }
  return null
}

export function eventParameters(draft: EventDraft) {
  // Keep disabled times in the draft, but send only the defaults for those sessions.
  const am = draft.has_am ? draft : defaults
  const pm = draft.has_pm ? draft : defaults
  return {
    p_event_name: draft.event_name.trim(),
    p_event_date: draft.event_date,
    p_venue: draft.venue.trim(),
    p_description: draft.description.trim(),
    p_has_am: draft.has_am,
    p_am_timein_start: am.am_timein_start,
    p_am_timein_cutoff: am.am_timein_cutoff,
    p_am_timeout_start: am.am_timeout_start,
    p_am_timeout_cutoff: am.am_timeout_cutoff,
    p_has_pm: draft.has_pm,
    p_pm_timein_start: pm.pm_timein_start,
    p_pm_timein_cutoff: pm.pm_timein_cutoff,
    p_pm_timeout_start: pm.pm_timeout_start,
    p_pm_timeout_cutoff: pm.pm_timeout_cutoff,
  }
}
