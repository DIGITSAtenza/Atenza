import { useId, useState } from 'react'
import { ChevronDown, ScanLine } from 'lucide-react'
import type { Command } from '../../../../shared/ledger'
import { scanStudentQrFile } from './files'
import { money } from './format'
import type { Account, LedgerSubmitHandler } from './format'

interface AccountsSectionProps {
  accounts: Account[]
  filteredAccounts: Account[]
  matched: boolean
  account: Account
  student: string
  own: boolean
  isFinance: boolean
  isRep: boolean
  canReport: boolean
  hasDesk: boolean
  period: string
  due: number
  held: number
  available: number
  search: string
  onSearchChange: (value: string) => void
  onSelectStudent: (studentId: string) => void
  onDispatch: (command: Command) => void
  onSubmit: LedgerSubmitHandler
  onFail: (message: string) => void
}

export function AccountsSection({
  accounts,
  filteredAccounts,
  matched,
  account,
  student,
  own,
  isFinance,
  isRep,
  canReport,
  hasDesk,
  period,
  due,
  held,
  available,
  search,
  onSearchChange,
  onSelectStudent,
  onDispatch,
  onSubmit,
  onFail,
}: AccountsSectionProps) {
  const [showCharges, setShowCharges] = useState(false)
  const chargesId = useId()
  const eligible = account.clearance.find((entry) => entry.period === period)
  const debtOptions = account.items.map((row) => (
    <option key={row.id} value={row.id} disabled={!row.available}>
      {row.title} · {money(row.available)}
    </option>
  ))

  return (
    <>
      {accounts.length > 1 && (
        <section className="admin-section ledger-lookup no-print" aria-label="Account lookup">
          <div className="ledger-search">
            <label>
              Find account
              <input type="search" placeholder="Name, ID, section" value={search} onChange={(e) => onSearchChange(e.target.value)} />
            </label>
            <label className="ledger-qr">
              <ScanLine aria-hidden="true" /> QR
              <input
                aria-label="Identify by QR"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) {
                    void scanStudentQrFile(file, accounts)
                      .then((matchedId) => {
                        onSelectStudent(matchedId)
                        onSearchChange('')
                      })
                      .catch(() => onFail('QR not recognized. Search by student ID.'))
                  }
                }}
              />
            </label>
          </div>
          <div id="finance-reader" />
          <label>
            {search ? `Matches (${filteredAccounts.length})` : 'Account'}
            <select
              value={matched ? student : ''}
              disabled={!filteredAccounts.length}
              onChange={(e) => {
                onSelectStudent(e.target.value)
                onSearchChange('')
              }}
            >
              <option disabled value="">
                {filteredAccounts.length ? 'Select a match' : 'No matches'}
              </option>
              {filteredAccounts.map((entry) => (
                <option key={entry.person.id} value={entry.person.id}>
                  {entry.person.id} · {entry.person.name}
                </option>
              ))}
            </select>
          </label>
          {!matched && (
            <p aria-live="polite" className="small muted">
              {filteredAccounts.length ? 'Select a match to see the account.' : 'Try another ID, name or section.'}
            </p>
          )}
        </section>
      )}
      <section className="admin-section ledger-account" hidden={!matched}>
        <h2>{account.person.name}</h2>
        <p>
          {student} · {account.person.section}
        </p>
        {(canReport || own || hasDesk) && (
          <strong className="ledger-clearance">
            {eligible?.attendanceHold
              ? 'Pending attendance review'
              : eligible?.eligible
                ? 'Financially cleared'
                : 'Not cleared'}{' '}
            · {eligible?.released ? 'Paper released' : 'Paper not released'}
          </strong>
        )}
        {(own || canReport || isRep) && (
          <>
            <dl className="ledger-balance">
              <div><dt>Required</dt><dd>{money(due)}</dd></div>
              <div><dt>Pending</dt><dd>{money(held)}</dd></div>
              <div><dt>Available to pay</dt><dd>{money(available)}</dd></div>
            </dl>
            {account.items.length > 0 && (
              <button type="button" className="ledger-breakdown" aria-expanded={showCharges}
                aria-controls={chargesId} onClick={() => setShowCharges(!showCharges)}>
                Charges ({account.items.length}) <ChevronDown aria-hidden="true" />
              </button>
            )}
            <div id={chargesId} className="ledger-charges" data-expanded={showCharges}>
              {account.items.map((row) => (
                <article key={row.id}>
                  <div className="line">
                    <strong>{row.title}</strong>
                    <strong>
                      {money(row.dueCents)} {row.kind === 'voluntary' ? 'optional' : 'remaining'}
                    </strong>
                  </div>
                  <small>
                    {row.period} · {row.kind} · Paid {money(row.paid)} · Waived {money(row.waived)} · Pending{' '}
                    {money(row.held)} {row.sanctionResolution ? '· ' + row.sanctionResolution : row.cancelled ? '· Cancelled' : ''} {row.due ? `· Due ${row.due}` : ''}
                  </small>
                  {isFinance && (
                    <div>
                      <small>Debt ID: {row.id}</small>
                    </div>
                  )}
                </article>
              ))}
            </div>
            <button type="button" onClick={() => window.print()}>
              Print statement
            </button>
          </>
        )}
        {hasDesk && !own && (
          <button
            type="button"
            disabled={!eligible?.eligible || eligible.released}
            onClick={() => {
              if (window.confirm(`Release ${period} paper to ${account.person.name}?`)) {
                onDispatch({ action: 'release', period, student })
              }
            }}
          >
            Confirm paper released
          </button>
        )}
      </section>
      {(own || isFinance || isRep) && account.items.length > 0 && (
        <section className="admin-section no-print" key={student + ':' + period} hidden={!matched}>
          <h2>
            {own ? 'Submit GCash transfer' : isRep ? 'Record pending collection' : 'Collect cash'}
          </h2>
          {!own && <p className="ledger-recipient">{account.person.name} · {student}</p>}
          <form onSubmit={(e) => onSubmit(e, own ? 'gcash' : isRep ? 'collect' : 'cash')}>
            <label>
              Apply to
              <select name="debt">
                {(!isRep || own) && <option value="">Required · oldest first</option>}
                {debtOptions}
              </select>
            </label>
            <label>
              {isFinance && !own ? 'Cash tendered' : 'Amount'} (₱)
              <input
                name="amount"
                inputMode="decimal"
                required
                placeholder="Enter amount"
              />
            </label>
            {own && (
              <>
                <label>
                  Reference number
                  <input name="ref" required />
                </label>
                <label>
                  Transfer date and time
                  <input name="note" type="datetime-local" required />
                </label>
                <label>
                  Transfer screenshot
                  <input type="file" name="proof" accept="image/*" required />
                </label>
              </>
            )}
            <button type="submit">
              {own ? 'Submit for verification' : isRep ? 'Record collection' : 'Confirm cash received'}
            </button>
          </form>
          {own && (
            <details>
              <summary>Request an exemption, appeal or report a missing payment</summary>
              <form onSubmit={(e) => onSubmit(e, String(new FormData(e.currentTarget).get('kind')))}>
                <label>
                  Request
                  <select name="kind">
                    <option value="dispute">Missing payment</option>
                    <option value="appeal">Sanction appeal</option>
                    <option value="exempt">Exemption</option>
                  </select>
                </label>
                <label>
                  Charge<select name="debt">{debtOptions}</select>
                </label>
                <label>
                  Amount (₱)
                  <input name="amount" inputMode="decimal" required />
                </label>
                <label>
                  Reason, date and collector
                  <input name="note" required />
                </label>
                <label>
                  Optional evidence
                  <input type="file" accept="image/*" name="proof" />
                </label>
                <button type="submit">Send request</button>
              </form>
            </details>
          )}
        </section>
      )}
    </>
  )
}
