import { isPayment } from '../../../../shared/ledger'
import { money, personName } from './format'
import type { Account, Transaction } from './format'

interface LedgerReceiptProps {
  receipt: Transaction
  accounts: Account[]
  onBack: () => void
}

export function LedgerReceipt({ receipt, accounts, onBack }: LedgerReceiptProps) {
  const accountItems = accounts.find((entry) => entry.person.id === receipt.student)?.items ?? []
  return (
    <section className="admin-section">
      <h2>DIGITS · {isPayment(receipt) ? 'Payment acknowledgment' : 'Transaction details'}</h2>
      <p>
        {personName(accounts, receipt.student)} · {receipt.student}
      </p>
      <p>
        {receipt.at} · {receipt.action} · {receipt.actor}
      </p>
      <p>{receipt.id}</p>
      {receipt.parts.map((part) => (
        <p key={part.debt}>
          {accountItems.find((row) => row.id === part.debt)?.title ?? part.debt} · {money(part.cents)}
        </p>
      ))}
      <strong>
        {money(receipt.cents)} · {receipt.ref || 'Cash'}
      </strong>
      <div className="no-print">
        <button type="button" onClick={() => window.print()}>
          Print / PDF
        </button>
        <button type="button" onClick={onBack}>
          Back
        </button>
      </div>
    </section>
  )
}
