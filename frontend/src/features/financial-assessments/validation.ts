import { centavos } from '../../lib/finance'
import type { Period, Summary } from './model'

export function proposal(fields: FormData, data: Summary, period: Period) {
  const event = data.events.find(e => e.id === fields.get('event'))
  if (!event || event.date < period.starts || event.date > period.ends) {
    throw Error('Choose an event in this semester.')
  }
  const kind = fields.get('kind')
  const audience = fields.get('audience')
  if (kind !== 'required' && kind !== 'voluntary') { throw Error('Choose a contribution type.') }
  if (audience !== 'everyone' && audience !== 'participants') { throw Error('Choose an audience.') }
  const deadline = String(fields.get('deadline'))
  const day = new Date(deadline + 'T00:00:00Z')
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== deadline || deadline < data.today) {
    throw Error('Choose today or a later deadline.')
  }
  const amount = String(fields.get('amount'))
  const cents = /^\d{1,8}(?:\.\d{1,2})?$/.test(amount) ? centavos(amount) : 0
  if (cents < 1 || cents > 2_147_483_647) {
    throw Error('Enter ₱0.01 to ₱21,474,836.47 with at most two decimal places.')
  }
  return { title: event.title, fields: { event: event.id, kind, audience, deadline, cents } }
}
