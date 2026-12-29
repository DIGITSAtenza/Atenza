import type { Summary, Campaign, Period } from './model'

export const term: Period = { id: 'first', term: 'first', year_start: 2026, starts: '2026-09-01',
  ends: '2027-01-31', regular: true, opened: false, enrolled: true }
export const campaign: Campaign = { id: 'one', period_id: term.id, title: 'IT Week', kind: 'required',
  cents: 10_000, state: 'pending', audience: 'everyone', deadline: '2027-01-20', issued: 0, effective_on: '2027-01-18' }
export const summary: Summary = { today: '2026-12-20', finance: true, organizer: true, mine: [],
  periods: [term], events: [{ id: 'event', title: campaign.title, date: campaign.effective_on }], campaigns: [campaign] }
