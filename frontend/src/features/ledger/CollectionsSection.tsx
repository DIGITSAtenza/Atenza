import { LocalTime } from '../../components/LocalTime'
import { sum } from '../../../../shared/ledger'
import type { Command } from '../../../../shared/ledger'
import { createToken, money, personName } from './format'
import type { Account, LedgerChooseHandler, Transaction } from './format'

interface EvidenceActionProps {
  entry: Transaction
  onDispatch: (command: Command) => void
}

export function EvidenceAction({ entry, onDispatch }: EvidenceActionProps) {
  if (!entry.hasProof) {
    return null
  }
  if (entry.proof) {
    return <img src={entry.proof} alt="Submitted evidence" style={{ maxWidth: '100%', maxHeight: 480 }} />
  }
  return (
    <button type="button" onClick={() => onDispatch({ action: 'evidence', parent: entry.id })}>
      View evidence
    </button>
  )
}

interface CollectionsSectionProps {
  isFinance: boolean
  accounts: Account[]
  queued: Transaction[]
  batch: string[]
  onBatchChange: (next: string[]) => void
  onSend: (commands: Command[]) => Promise<void>
  onDispatch: (command: Command) => void
  onChoose: LedgerChooseHandler
}

export function CollectionsSection({
  isFinance,
  accounts,
  queued,
  batch,
  onBatchChange,
  onSend,
  onDispatch,
  onChoose,
}: CollectionsSectionProps) {
  return (
    <section className="admin-section">
      <h2>{isFinance ? 'Verify collections' : 'Submit remittance'}</h2>
      <p>
        {queued.length
          ? `${queued.length} pending · ${money(sum(queued.map((entry) => entry.cents)))}`
          : isFinance ? 'No collections awaiting verification.' : 'No collections ready to remit.'}
      </p>
      {queued.map((entry) => (
        <article key={entry.id}>
          <label>
            <input
              type="checkbox"
              checked={batch.includes(entry.id)}
              onChange={() =>
                onBatchChange(
                  batch.includes(entry.id)
                    ? batch.filter((id) => id !== entry.id)
                    : [...batch, entry.id],
                )
              }
            />{' '}
            {personName(accounts, entry.student)} · {money(entry.cents)} · {entry.action} ·{' '}
            {entry.ref || personName(accounts, entry.actor)}
          </label>
          <p>
            {entry.note} · <LocalTime value={entry.at} />
          </p>
          <EvidenceAction entry={entry} onDispatch={onDispatch} />
          {isFinance && (
            <button type="button" onClick={() => onChoose('reject', entry)}>
              Reject with reason
            </button>
          )}
        </article>
      ))}
      <button
        type="button"
        disabled={!batch.length || !queued.length}
        onClick={() => {
          const ref = createToken()
          const expected = sum(queued.map((entry) => (batch.includes(entry.id) ? entry.cents : 0)))
          if (
            window.confirm(
              `${isFinance ? 'Verified against counted cash or receiving account' : 'Submit remittance'} · ${money(expected)}?`,
            )
          ) {
            void onSend(batch.map((parent) => ({ action: isFinance ? 'confirm' : 'submit', parent, ref })))
            onBatchChange([])
          }
        }}
      >
        {isFinance ? 'Confirm selected' : 'Submit selected'}
      </button>
    </section>
  )
}
