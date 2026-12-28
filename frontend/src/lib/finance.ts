/** Nonnegative PHP amounts; reject fractions of a centavo rather than rounding. */
export function centavos(pesos: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(pesos)) {
    throw new Error('Invalid peso amount')
  }
  const [whole, fraction = ''] = pesos.split('.')
  const amount = Number(whole + fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError('Amount exceeds safe range')
  }
  return amount
}

export function sumCentavos(amounts: readonly number[]): number {
  return amounts.reduce((total, amount) => {
    if (amount < 0 || !Number.isSafeInteger(amount) || !Number.isSafeInteger(total + amount)) {
      throw new RangeError('Invalid centavo total')
    }
    return total + amount
  }, 0)
}

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const formatPhp = (cents: number) => php.format(cents / 100)

export interface LedgerConfirmationInput {
  action: string
  studentName: string
  targetId?: string
  targetName?: string
  note?: string
  campaignLabel?: string
  period?: string
  appliedCents?: number
  changeCents?: number
}

export function formatLedgerConfirmation(input: LedgerConfirmationInput): string {
  const verb = input.note === 'revoke' ? 'Revoke' : 'Grant'
  const prep = input.note === 'revoke' ? 'from' : 'to'
  const recipient =
    input.targetId && input.targetName && input.targetName !== input.targetId
      ? `${input.targetName} (${input.targetId})`
      : input.targetName || input.targetId || ''

  if (input.action === 'desk') {
    return `${verb} clearance desk permission ${prep} ${recipient}?`
  }
  if (input.action === 'grant') {
    const campaign = input.campaignLabel ? ` for ${input.campaignLabel}` : ''
    return `${verb} collection permission ${prep} ${recipient}${campaign}?`
  }
  if (input.action === 'transfer') {
    return `transfer · ${recipient} · ${formatPhp(input.appliedCents ?? 0)}?`
  }
  if (input.action === 'reconcile') {
    const label = input.targetId === 'GCash' ? 'GCash' : input.targetName || input.targetId || ''
    return `reconcile · ${label} · ${formatPhp(input.appliedCents ?? 0)}?`
  }
  if (input.action === 'close') {
    return `Request semester closure for ${input.period ?? ''}?`
  }
  const change = input.changeCents ? ` · Return ${formatPhp(input.changeCents)} change` : ''
  return `${input.action} · ${input.studentName} · ${formatPhp(input.appliedCents ?? 0)}${change}?`
}
