export interface SanctionRow {
  id: number
  event_id: string
  amount: number | string
  status: string
  paidCents?: number
  waivedCents?: number
  refundedCents?: number
  resolution?: 'waived' | 'refunded' | null
  cancelled?: boolean
  needsReview?: boolean
  exempt?: boolean
  events: { event_name: string; event_date: string } | null
}

export function balance(row: SanctionRow) {
  const assessed = Math.round(Number(row.amount) * 100)
  const paid = row.paidCents ?? (row.status === 'paid' ? assessed : 0)
  const collected = row.resolution === 'refunded' ? 0 : paid
  const refunded = row.refundedCents || (row.resolution === 'refunded' ? assessed : 0)
  const waived = row.resolution === 'waived' ? assessed : row.waivedCents ?? 0
  if (![assessed,paid,refunded,waived].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !['paid','unpaid'].includes(row.status) || paid > assessed || waived > assessed) {
    throw new Error('Invalid sanction balance. Review the financial records.')
  }
  const outstanding = row.resolution || row.cancelled ? 0 : Math.max(0,assessed-collected-waived)
  const pending = row.needsReview ? assessed : 0
  return {assessed,collected,outstanding,waived,refunded,pending}
}

export function statusLabel(row: SanctionRow) {
  const {assessed,waived,collected,refunded,outstanding} = balance(row)
  if (row.resolution === 'refunded') { return 'Refunded' }
  if (row.resolution === 'waived' || (waived && waived === assessed)) { return 'Waived' }
  if (row.needsReview && row.exempt) { return collected || refunded ? 'Refund pending' : 'Waiver pending' }
  if (row.needsReview) { return 'Reconciliation pending' }
  if (row.cancelled) { return 'Cancelled' }
  if (outstanding && collected) { return 'Partially paid' }
  return outstanding ? 'Unpaid' : 'Paid'
}

function totals() {
  return { issued:0, assessed:0, paid:0, unpaid:0, collected:0, outstanding:0, waived:0, refunded:0, pending:0 }
}

// Sum centavos so event balances reconcile exactly with the report total.
export function sanctionReport(rows: SanctionRow[]) {
  const summary = totals()
  const events = new Map<string, ReturnType<typeof totals> & { id: string; name: string; date: string }>()
  for (const row of rows) {
    const amount = balance(row)
    const event = events.get(row.event_id) ?? {
      ...totals(), id: row.event_id, name: row.events?.event_name ?? row.event_id, date: row.events?.event_date ?? '',
    }
    for (const item of [summary, event]) {
      item.issued++
      if (amount.outstanding) { item.unpaid++ }
      else if (amount.collected) { item.paid++ }
      item.assessed += amount.assessed
      item.collected += amount.collected
      item.outstanding += amount.outstanding
      item.waived += amount.waived
      item.refunded += amount.refunded
      item.pending += amount.pending
    }
    events.set(row.event_id, event)
  }
  return { ...summary, events: [...events.values()].sort((a, b) => b.date.localeCompare(a.date)) }
}
