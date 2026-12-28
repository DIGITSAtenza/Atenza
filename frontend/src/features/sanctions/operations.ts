import { expectedState } from './expectedState'
import { apiRequest } from '../../lib/api'
import { FINANCE_ENABLED } from '../../lib/features'
import { request } from './queries'
import type { Access, Operation, Sanction, Scope } from './types'
import type { Command, View } from '../../../../shared/ledger'
import { balance } from '../../lib/sanctionReport'

export const labels = {
  pay: 'Confirm cash payment', reverse: 'Request reversal', refund: 'Request refund',
  waived: 'Approve waiver', refunded: 'Confirm completed refund', reconcile: 'Confirm reconciliation',
}

export function operations(row: Sanction, access: Access, actor: number): Operation[] {
  if (actor === row.user_id || row.locked || !['treasury','audit'].includes(access)) { return [] }
  const treasury = access === 'treasury' && FINANCE_ENABLED
  if (row.needsReview) {
    if (!row.exempt || row.resolution) { return ['reconcile'] }
    if (row.legacy) { return ['refunded'] }
    if (row.paidCents > 0) { return treasury && row.source ? ['refund'] : [] }
    return [row.refundedCents ? 'refunded' : 'waived']
  }
  if (!treasury || row.resolution || row.cancelled || ['submitted','reviewing'].includes(row.caseState ?? '')) { return [] }
  const options: Operation[] = []
  if (balance(row).outstanding) { options.push('pay') }
  if (row.source && row.paidCents) { options.push('reverse') }
  return options
}

export async function execute(scope: Scope, row: Sanction, action: Operation, note: string, signal: AbortSignal) {
  const expected = expectedState(row)
  const result = await request<{resolved:true} | {command:Command; revision:string}>(scope,'sanction_action',{
    p_id:row.id, p_action:action, p_expected:expected, p_note:note,
  },signal)
  if ('resolved' in result) { return 'Financial reconciliation recorded.' }
  const token = crypto.randomUUID()
  const response = await apiRequest<View>('/api/finance',{
    method:'POST', signal,
    body:JSON.stringify({org:scope.org, request:token, revision:result.revision, commands:[result.command]}),
  })
  signal.throwIfAborted()
  if (!response.history.some(entry => entry.id === token + ':1' && entry.action === result.command.action)) {
    throw new Error('Check Finance activity before retrying.')
  }
  return action === 'pay' ? 'Payment confirmed.' : 'Request submitted. A separate approval is required in Finance.'
}
