import { isUpcomingEvent } from '../events/lifecycle'
import type { StudentEvent } from '../../lib/studentEvents'

export function isEligibleForQr(event: Pick<StudentEvent, 'event_date' | 'status'>, today: string): boolean {
  return isUpcomingEvent(event, today)
}

export function eligibleEventsForQr(events: readonly StudentEvent[], today: string): StudentEvent[] {
  return events
    .filter((event) => isEligibleForQr(event, today))
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || a.id - b.id)
}

export function suggestEventForToday(events: readonly StudentEvent[], today: string): StudentEvent | null {
  const todays = events.filter((event) => event.event_date === today)
  const active = todays.filter((event) => event.status === 'active')
  if (active.length === 1) { return active[0] }
  if (todays.length === 1) { return todays[0] }
  return null
}

export function resolveSelectedEventId(
  requestedEventId: string | null,
  events: readonly StudentEvent[],
  today: string,
): string {
  const requested = (requestedEventId ?? '').trim()
  if (requested) { return requested }
  return suggestEventForToday(events, today)?.event_id ?? ''
}

export function ineligibleReasonMessage(
  event: Pick<StudentEvent, 'event_name' | 'event_date' | 'status'>,
  today: string,
): string {
  const status = (event.status ?? 'upcoming').toLowerCase()
  if (status === 'cancelled') {
    return `${event.event_name} has been cancelled, so its attendance QR code is no longer active.`
  }
  if (status === 'completed') {
    return `${event.event_name} has already been completed, so its attendance QR code is closed.`
  }
  if (event.event_date < today) {
    return `${event.event_name} (${event.event_date}) has already passed, so its attendance QR code is no longer available.`
  }
  return `${event.event_name} is not currently open for attendance.`
}
