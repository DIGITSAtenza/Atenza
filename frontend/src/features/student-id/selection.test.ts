import { describe, expect, it } from 'vitest'
import type { StudentEvent } from '../../lib/studentEvents'
import {
  eligibleEventsForQr,
  ineligibleReasonMessage,
  resolveSelectedEventId,
  suggestEventForToday,
} from './selection'

function makeEvent(overrides: Partial<StudentEvent>): StudentEvent {
  return {
    id: 1,
    org_id: 1,
    event_id: 'EVT-1',
    event_name: 'Assembly',
    event_date: '2026-08-20',
    status: 'upcoming',
    description: null,
    venue: 'Gym',
    has_am_session: 1,
    has_pm_session: 0,
    am_timein_start: null,
    am_timein_cutoff: null,
    pm_timein_start: null,
    pm_timein_cutoff: null,
    ...overrides,
  }
}

describe('student-id selection', () => {
  const today = '2026-08-20'

  it('filters out past, completed, and cancelled events and sorts ascending by date', () => {
    const events = [
      makeEvent({ id: 1, event_id: 'EVT-PAST', event_date: '2026-08-19', status: 'active' }),
      makeEvent({ id: 2, event_id: 'EVT-DONE', event_date: today, status: 'completed' }),
      makeEvent({ id: 3, event_id: 'EVT-CANCEL', event_date: '2026-08-22', status: 'cancelled' }),
      makeEvent({ id: 4, event_id: 'EVT-LATER', event_date: '2026-08-25', status: 'upcoming' }),
      makeEvent({ id: 5, event_id: 'EVT-TODAY', event_date: today, status: 'active' }),
    ]

    expect(eligibleEventsForQr(events, today).map((e) => e.event_id)).toEqual([
      'EVT-TODAY',
      'EVT-LATER',
    ])
  })

  it('auto-suggests a single active event today or single event today, and preserves requested deep links', () => {
    const activeToday = makeEvent({ id: 1, event_id: 'EVT-ACTIVE', event_date: today, status: 'active' })
    const upcomingToday = makeEvent({ id: 2, event_id: 'EVT-UP', event_date: today, status: 'upcoming' })
    const tomorrow = makeEvent({ id: 3, event_id: 'EVT-TOMORROW', event_date: '2026-08-21', status: 'upcoming' })

    expect(suggestEventForToday([activeToday, upcomingToday], today)?.event_id).toBe('EVT-ACTIVE')
    expect(suggestEventForToday([upcomingToday, tomorrow], today)?.event_id).toBe('EVT-UP')
    expect(suggestEventForToday([tomorrow], today)).toBeNull()
    expect(suggestEventForToday([upcomingToday, makeEvent({ id: 4, event_id: 'EVT-UP2', event_date: today })], today)).toBeNull()

    expect(resolveSelectedEventId('EVT-DEEP', [activeToday], today)).toBe('EVT-DEEP')
    expect(resolveSelectedEventId(null, [activeToday], today)).toBe('EVT-ACTIVE')
  })

  it('explains why cancelled, completed, and past events are ineligible', () => {
    expect(ineligibleReasonMessage(makeEvent({ status: 'cancelled' }), today)).toContain('cancelled')
    expect(ineligibleReasonMessage(makeEvent({ status: 'completed' }), today)).toContain('completed')
    expect(ineligibleReasonMessage(makeEvent({ event_date: '2026-08-19', status: 'upcoming' }), today)).toContain('already passed')
  })
})
