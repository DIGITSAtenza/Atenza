import { expect, it } from 'vitest'
import { summary, term } from './fixtures.test-data'
import { proposal } from './validation'

function validate(overrides: Record<string, string>) {
  const form = new FormData()
  for (const [key, value] of Object.entries({ event: 'event', kind: 'required', audience: 'everyone',
    deadline: summary.today, amount: '0.01', ...overrides })) {
    form.set(key, value)
  }
  return proposal(form, summary, term).fields
}

it('converts the smallest and largest supported amounts exactly', () => {
  expect(validate({}).cents).toBe(1)
  expect(validate({ amount: '21474836.47' }).cents).toBe(2_147_483_647)
})
it.each(['0', '-1', '21474836.48', '0.001', '1e3'])('rejects %s', amount => {
  expect(() => validate({ amount })).toThrow()
})
it('checks eligibility inputs and calendar dates', () => {
  for (const [key, value] of [['event','unknown'], ['kind','membership'], ['audience','all'],
    ['deadline','2026-12-19'], ['deadline','2027-02-29']]) {
    expect(() => validate({ [key]: value })).toThrow()
  }
})
