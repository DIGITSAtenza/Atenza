import type { FormEvent } from 'react'
import type { View } from '../../../../shared/ledger'

export type Transaction = View['history'][number]
export type Account = View['accounts'][number]
export type LedgerSubmitHandler = (event: FormEvent<HTMLFormElement>, action: string) => void
export type LedgerChooseHandler = (action: string, entry: Transaction) => void

export const NON_MONETARY_ACTIONS = new Set([
  'desk',
  'grant',
  'release',
  'close',
  'sign',
  'review',
  'endorse',
  'approve',
  'deny',
  'ack',
])

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })

export function money(cents: number): string {
  return php.format(cents / 100)
}

export function roleLabel(person: View['p']): string {
  return person.admin ? 'Administrator' : person.roles.join(', ') || 'Student'
}

export function createToken(): string {
  return crypto.randomUUID()
}

export function isoNow(): string {
  return new Date().toISOString()
}

export function personName(accounts: Account[], id: string): string {
  return accounts.find((entry) => entry.person.id === id)?.person.name ?? id
}

export function pendingFor(entry: Transaction, isFinance: boolean, actorId: string): boolean {
  return (
    entry.pending &&
    (isFinance
      ? (entry.action === 'gcash' || entry.submitted) && entry.student !== actorId
      : entry.actor === actorId && !entry.submitted)
  )
}
