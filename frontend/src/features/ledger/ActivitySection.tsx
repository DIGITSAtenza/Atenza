import { LocalTime } from '../../components/LocalTime'
import { isPayment } from '../../../../shared/ledger'
import type { Command } from '../../../../shared/ledger'
import { exportActivityExcel } from './files'
import { money, NON_MONETARY_ACTIONS, personName } from './format'
import type { Account, LedgerChooseHandler, Transaction } from './format'

interface ActivitySectionProps {
  actorId: string
  isFinance: boolean
  canReport: boolean
  accounts: Account[]
  activity: Transaction[]
  filter: string
  onFilterChange: (value: string) => void
  onSelectReceipt: (entry: Transaction) => void
  onChoose: LedgerChooseHandler
  onDispatch: (command: Command) => void
  onFail: (message: string) => void
}

export function ActivitySection({
  actorId,
  isFinance,
  canReport,
  accounts,
  activity,
  filter,
  onFilterChange,
  onSelectReceipt,
  onChoose,
  onDispatch,
  onFail,
}: ActivitySectionProps) {
  return (
    <section className="admin-section">
      <h2>Activity &amp; receipts</h2>
      <label>
        Search transactions
        <input value={filter} onChange={(e) => onFilterChange(e.target.value)} />
      </label>
      <button type="button" onClick={() => window.print()}>
        Print / PDF
      </button>
      {canReport && (
        <button
          type="button"
          onClick={() => void exportActivityExcel(activity).catch(() => onFail('Export failed. Try printing.'))}
        >
          Excel
        </button>
      )}
      {!activity.length && <p className="muted">{filter ? 'No matching transactions.' : 'No transactions yet.'}</p>}
      {activity.map((entry) => (
        <article key={entry.id}>
          <strong>
            {entry.action} ·{' '}
            {entry.student
              ? personName(accounts, entry.student)
              : entry.target === 'GCash'
                ? 'GCash'
                : entry.target
                  ? personName(accounts, entry.target)
                  : entry.period}
            {NON_MONETARY_ACTIONS.has(entry.action) ? '' : ` ${money(entry.cents)}`}
          </strong>
          <p>
            <LocalTime value={entry.at} /> · {personName(accounts, entry.actor)} · {entry.note} {entry.ref}{' '}
            {entry.pending ? '· Pending verification' : ''} {entry.approved ? '· Approved' : ''}{' '}
            {entry.acked ? '· Acknowledged' : ''}
          </p>
          <small>{entry.id}</small>
          {isPayment(entry) && (
            <div>
              <button id={'receipt-' + entry.id} type="button" onClick={() => onSelectReceipt(entry)}>
                Receipt
              </button>
              {isFinance && entry.student !== actorId && entry.action !== 'import' && !entry.adjusted && (
                <>
                  <button type="button" onClick={() => onChoose('refund', entry)}>
                    Refund
                  </button>
                  <button type="button" onClick={() => onChoose('reverse', entry)}>
                    Reverse
                  </button>
                </>
              )}
            </div>
          )}
          {entry.student === actorId && entry.action === 'refund' && entry.approved && !entry.acked && (
            <button type="button" onClick={() => onDispatch({ action: 'ack', parent: entry.id })}>
              Acknowledge refund
            </button>
          )}
        </article>
      ))}
    </section>
  )
}
