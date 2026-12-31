import { representative } from '../../../../shared/ledger'
import type { Command, View } from '../../../../shared/ledger'
import { EvidenceAction } from './CollectionsSection'
import { money, personName } from './format'
import type { Account, LedgerChooseHandler, LedgerSubmitHandler, Transaction } from './format'

interface CasesSectionProps {
  actor: View['p']
  isFinance: boolean
  accounts: Account[]
  history: Transaction[]
  onDispatch: (command: Command) => void
  onChoose: LedgerChooseHandler
}

export function CasesSection({
  actor,
  isFinance,
  accounts,
  history,
  onDispatch,
  onChoose,
}: CasesSectionProps) {
  return (
    <section className="admin-section">
      <h2>Open requests</h2>
      {!history.some((entry) => entry.unresolved) && <p className="muted">No requests awaiting review.</p>}
      {history.map(
        (entry) =>
          entry.unresolved && (
            <article key={entry.id}>
              {personName(accounts, entry.student)} · {entry.action} · {money(entry.cents)}
              <p>{entry.note}</p>
              <EvidenceAction entry={entry} onDispatch={onDispatch} />
              {actor.admin && entry.action === 'appeal' && !entry.reviewed && entry.student !== actor.id && (
                <button type="button" onClick={() => onChoose('review', entry)}>
                  Review attendance
                </button>
              )}
              {isFinance && entry.student !== actor.id && (
                <>
                  {entry.action === 'appeal' && !entry.reviewed ? (
                    <p className="small muted">Awaiting admin attendance review.</p>
                  ) : !entry.endorsed ? (
                    <button type="button" onClick={() => onChoose('endorse', entry)}>
                      Endorse
                    </button>
                  ) : entry.endorsedBy !== actor.id &&
                    !(['reverse', 'refund'].includes(entry.action) && entry.actor === actor.id) ? (
                    <button type="button" onClick={() => onChoose('approve', entry)}>
                      Final approval
                    </button>
                  ) : (
                    <p className="small muted">Awaiting second finance officer.</p>
                  )}
                  <button type="button" onClick={() => onChoose('deny', entry)}>
                    Deny
                  </button>
                </>
              )}
            </article>
          ),
      )}
    </section>
  )
}

interface PermissionsSectionProps {
  actor: View['p']
  isFinance: boolean
  accounts: Account[]
  onSubmit: LedgerSubmitHandler
}

export function PermissionsSection({
  actor,
  isFinance,
  accounts,
  onSubmit,
}: PermissionsSectionProps) {
  const campaigns = [
    ...new Map(
      accounts.flatMap((entry) => entry.items.map((row) => [row.campaign, row] as const)),
    ).values(),
  ].filter((row) => row.kind !== 'sanction')

  return (
    <section className="admin-section">
      <h2>Assignments</h2>
      {actor.admin && (
        <form onSubmit={(e) => onSubmit(e, 'desk')}>
          <label>
            Clearance desk
            <select name="target">
              {accounts.map(
                (entry) =>
                  entry.person.id !== actor.id && (
                    <option key={entry.person.id} value={entry.person.id}>
                      {entry.person.name}
                    </option>
                  ),
              )}
            </select>
          </label>
          <PermissionSelect />
        </form>
      )}
      {isFinance && (
        <form onSubmit={(e) => onSubmit(e, 'grant')}>
          <label>
            Representative
            <select name="target">
              {accounts.map(
                (entry) =>
                  representative(entry.person) && (
                    <option key={entry.person.id} value={entry.person.id}>
                      {entry.person.name}
                    </option>
                  ),
              )}
            </select>
          </label>
          <label>
            Campaign
            <select name="debt">
              {campaigns.map((row) => (
                <option key={row.campaign} value={row.campaign}>
                  {row.period} · {row.title}
                </option>
              ))}
            </select>
          </label>
          <PermissionSelect />
        </form>
      )}
    </section>
  )
}

function PermissionSelect() {
  return (
    <>
      <label>
        Permission
        <select name="note">
          <option>grant</option>
          <option>revoke</option>
        </select>
      </label>
      <button type="submit">Save permission</button>
    </>
  )
}
