import { expect, it } from 'vitest'
import { campaign, summary, term } from './fixtures.test-data'
import { outcome, prepare } from './commands'

it('checks permissions, semester and campaign state', () => {
  expect(() => prepare({ ...summary, finance: false }, term, 'open')).toThrow(/officer/)
  expect(() => prepare({ ...summary, organizer: false }, term, 'propose')).toThrow(/organizer/)
  expect(() => prepare(summary, { ...term, opened: true }, 'open')).toThrow()
  expect(() => prepare(summary, { ...term, id: 'other' }, 'approve', campaign)).toThrow()
  expect(() => prepare(summary, term, 'sync', campaign)).toThrow()
  const approved = { ...campaign, state: 'approved' as const }
  const updated = { ...summary, campaigns: [approved] }
  expect(() => prepare(updated, term, 'decline', approved)).toThrow()
  expect(prepare(updated, term, 'sync', approved).payload).toEqual({ period: term.id, campaign: campaign.id })
})
it('distinguishes voluntary approval from issued charges', () => {
  const approval = prepare(summary, term, 'approve', campaign)
  expect(outcome(approval, 7)).toContain('7')
  expect(outcome({ ...approval, kind: 'voluntary' }, 0)).toContain('No charges')
})
