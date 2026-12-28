import type { Sanction } from './types'

export function expectedState(row: Sanction) {
  return {
    status:row.status, paid:row.paidCents, waived:row.waivedCents, version:row.reviewVersion,
    case:row.review, source:row.source, exempt:row.exempt, amount:Number(row.amount), resolution:row.resolution,
  }
}
