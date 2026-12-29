import type { Action, Campaign, Period, Summary } from './model'
import { proposal } from './validation'

export interface Command {
  action: Action
  payload: { period: string; campaign?: string; [key: string]: string | number | undefined }
  title: string
  cents: number
  audience: string
  deadline: string | null
  kind: string
}

export function prepare(data: Summary, term: Period, action: Action, campaign?: Campaign, fields?: FormData): Command {
  const period = term.id
  if (action === 'propose') {
    if (!data.organizer || !fields) { throw Error('Event organizer required.') }
    const draft = proposal(fields, data, term)
    return { action, title: draft.title, ...draft.fields, payload: { period, ...draft.fields } }
  }
  if (!data.finance) { throw Error('Finance officer required.') }
  if (action === 'open') {
    if (!term.regular || term.opened || term.starts > data.today) {
      throw Error('Choose an unopened regular semester that has started.')
    }
    return { action, payload: { period }, title: 'Membership fee', cents: 5000,
      audience: 'everyone', deadline: null, kind: 'membership' }
  }
  const item = data.campaigns.find(c => c.id === campaign?.id && c.period_id === period)
  if (!item || item.state !== (action === 'sync' ? 'approved' : 'pending') ||
    (action === 'sync' && item.kind === 'voluntary')) {
    throw Error('Collection changed. Refresh before continuing.')
  }
  return { ...item, action, payload: { period, campaign: item.id } }
}

export function outcome(command: Command, issued: number) {
  switch (command.action) {
    case 'propose': return 'Proposal submitted for finance approval.'
    case 'decline': return 'Proposal declined.'
    case 'open': return 'Clearance opened. New charges issued: ' + issued + '.'
    case 'sync': return 'Eligibility checked. New charges issued: ' + issued + '.'
    case 'approve': return command.kind === 'voluntary' ? 'Voluntary contribution approved. No charges issued.'
      : 'Contribution approved. New charges issued: ' + issued + '.'
  }
}
