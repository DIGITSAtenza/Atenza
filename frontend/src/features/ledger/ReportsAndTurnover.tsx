import { finance, sum } from '../../../../shared/ledger'
import type { Command, View } from '../../../../shared/ledger'
import { parseImportFile } from './files'
import { money, personName } from './format'
import type { Account, LedgerSubmitHandler, Transaction } from './format'

interface ReportsSectionProps {
  actor: View['p']
  isFinance: boolean
  accounts: Account[]
  period: string
  gcash: number
  onSubmit: LedgerSubmitHandler
  onDispatch: (command: Command) => void
}

export function ReportsSection({
  actor,
  isFinance,
  accounts,
  period,
  gcash,
  onSubmit,
  onDispatch,
}: ReportsSectionProps) {
  const cleared = accounts.filter((entry) =>
    entry.clearance.some((row) => row.period === period && row.eligible),
  )
  const released = accounts.filter((entry) =>
    entry.clearance.some((row) => row.period === period && row.released),
  )
  const releasedUncleared = released.filter((entry) =>
    entry.clearance.some((row) => row.period === period && !row.eligible),
  ).length

  return (
    <section className="admin-section">
      <h2>Reconciliation</h2>
      <p>
        {cleared.length} cleared · {released.length} released
        {releasedUncleared > 0 && ` · ${releasedUncleared} released without current clearance`}
      </p>
      <p>
        GCash {money(gcash)} · Officer cash {money(sum(accounts.map((entry) => entry.held)))}
      </p>
      {accounts.map((entry) => (
        <article key={entry.person.id}>
          {entry.person.name} · {entry.person.section}{' '}
          {finance(entry.person) && `· Cash ${money(entry.held)}`}
          <p>
            Required balance{' '}
            {money(sum(entry.items.map((row) => (row.kind === 'voluntary' ? 0 : row.dueCents))))} ·
            Pending {money(sum(entry.items.map((row) => row.held)))}
          </p>
        </article>
      ))}
      {isFinance && (
        <>
          <form onSubmit={(e) => onSubmit(e, 'reconcile')}>
            <label>
              Counted balance
              <select name="target">
                <option value={actor.id}>My cash</option>
                <option>GCash</option>
              </select>
            </label>
            <label>
              Actual (₱)
              <input name="amount" required />
            </label>
            <label>
              Discrepancy notes
              <input name="note" />
            </label>
            <button type="submit">Record count</button>
          </form>
          <button type="button" onClick={() => onDispatch({ action: 'publish' })}>
            Publish collection total
          </button>
        </>
      )}
      <button type="button" onClick={() => window.print()}>
        Print / PDF
      </button>
    </section>
  )
}

interface TurnoverSectionProps {
  actor: View['p']
  accounts: Account[]
  history: Transaction[]
  period: string
  open: string[]
  onSubmit: LedgerSubmitHandler
  onDispatch: (command: Command) => void
}

export function TurnoverSection({
  actor,
  accounts,
  history,
  period,
  open,
  onSubmit,
  onDispatch,
}: TurnoverSectionProps) {
  const isSigned = history.some((entry) => entry.action === 'sign' && entry.period === period)
  const isOpen = open.includes(period)
  const openClosures = history.filter(
    (entry) => entry.action === 'close' && entry.period === period && entry.actor !== actor.id,
  )
  return (
    <section className="admin-section">
      <h2>Cash turnover</h2>
      <form onSubmit={(e) => onSubmit(e, 'transfer')}>
        <label>
          Receiving officer
          <select name="target">
            {accounts.map(
              (entry) =>
                finance(entry.person) &&
                entry.person.id !== actor.id && (
                  <option key={entry.person.id} value={entry.person.id}>
                    {entry.person.name}
                  </option>
                ),
            )}
          </select>
        </label>
        <label>
          Cash (₱)
          <input name="amount" required />
        </label>
        <label>
          Handover notes
          <input name="note" required />
        </label>
        <button type="submit">Request transfer</button>
      </form>
      {history.map(
        (entry) =>
          entry.action === 'transfer' &&
          !entry.accepted &&
          entry.target === actor.id && (
            <button
              key={entry.id}
              type="button"
              onClick={() => onDispatch({ action: 'accept', parent: entry.id })}
            >
              Accept {money(entry.cents)} from {personName(accounts, entry.actor)}
            </button>
          ),
      )}
      <h2>Semester close</h2>
      {isSigned ? (
        <p className="muted">Semester closed and signed.</p>
      ) : !isOpen ? (
        <p className="muted">Open semester clearance before closing.</p>
      ) : (
        <>
          {actor.roles.includes('Treasurer') && (
            <form onSubmit={(e) => onSubmit(e, 'close')}>
              <label>
                Reconciliation notes
                <input required name="note" />
              </label>
              <button type="submit">Request closure</button>
            </form>
          )}
          {actor.roles.includes('Auditor') &&
            openClosures.map((entry) => (
              <button
                type="button"
                key={entry.id}
                onClick={() => onDispatch({ action: 'sign', period, parent: entry.id })}
              >
                Sign closure · {entry.note}
              </button>
            ))}
        </>
      )}
    </section>
  )
}

interface ImportsSectionProps {
  actorId: string
  accounts: Account[]
  history: Transaction[]
  preview: Command[]
  onPreviewChange: (next: Command[]) => void
  onSend: (commands: Command[]) => Promise<void>
  onFail: (message: string) => void
}

export function ImportsSection({
  actorId,
  accounts,
  history,
  preview,
  onPreviewChange,
  onSend,
  onFail,
}: ImportsSectionProps) {
  return (
    <section className="admin-section">
      <h2>Historical payments</h2>
      <p>CSV or XLSX · use exact debt IDs from Accounts. Historical settlements do not add cash.</p>
      <pre>student,debt,pesos,reference</pre>
      <label>
        File
        <input
          type="file"
          accept=".csv,.xlsx"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) {
              onPreviewChange([])
              void parseImportFile(file, accounts, history, actorId)
                .then((commands) => onPreviewChange(commands))
                .catch((error: unknown) =>
                  onFail(error instanceof Error ? error.message : 'Check your file.'),
                )
            }
          }}
        />
      </label>
      {preview.map((entry) => (
        <p key={entry.ref}>
          {entry.student} · {entry.debt} · {money(entry.cents ?? 0)} · {entry.ref}
        </p>
      ))}
      <button
        type="button"
        disabled={!preview.length}
        onClick={() => {
          void onSend(preview)
          onPreviewChange([])
        }}
      >
        Approve {preview.length} records
      </button>
    </section>
  )
}
