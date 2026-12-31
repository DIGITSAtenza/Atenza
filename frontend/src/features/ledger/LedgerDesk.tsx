import { useState } from 'react'
import type { FormEvent } from 'react'
import { finance, reporting, representative, sum } from '../../../../shared/ledger'
import type { Command, View } from '../../../../shared/ledger'
import { AccountsSection } from './AccountsSection'
import { ActivitySection } from './ActivitySection'
import { CasesSection, PermissionsSection } from './CasesAndPermissions'
import { CollectionsSection } from './CollectionsSection'
import { money, pendingFor, personName, roleLabel } from './format'
import type { Transaction } from './format'
import { LedgerReceipt } from './LedgerReceipt'
import { ImportsSection, ReportsSection, TurnoverSection } from './ReportsAndTurnover'
import { confirmLedgerCommand, prepareLedgerCommand } from './commands'

interface LedgerDeskProps {
  view: View
  send: (commands: Command[], onSaved?: (entryId: string) => void) => Promise<void>
  fail: (message: string) => void
}

export function LedgerDesk({ view, send, fail }: LedgerDeskProps) {
  const { accounts, p, history } = view
  const isFinance = finance(p)
  const isRep = representative(p)
  const canReport = reporting(p)

  const [tab, setTab] = useState('Accounts')
  const [selected, setSelected] = useState(
    accounts.find((entry) => entry.items.length && entry.person.id !== p.id)?.person.id ?? p.id,
  )
  const [period, setPeriod] = useState(view.open[0] ?? view.periods[0] ?? '')
  const [receipt, setReceipt] = useState<Transaction>()
  const [lastPayment, setLastPayment] = useState<{ id: string; change: number }>()
  const payment = history.find((row) => row.id === lastPayment?.id && row.student === selected)
  const [search, setSearch] = useState('')
  const [batch, setBatch] = useState<string[]>([])
  const [preview, setPreview] = useState<Command[]>([])
  const [filter, setFilter] = useState('')

  const account = accounts.find((entry) => entry.person.id === selected) ?? accounts[0]
  if (!account) {
    return <p>No account available.</p>
  }

  const student = account.person.id
  const own = student === p.id
  const due = sum(account.items.map((row) => (row.kind === 'voluntary' ? 0 : row.dueCents)))
  const available = sum(account.items.map((row) => (row.kind === 'voluntary' ? 0 : row.available)))
  const held = sum(account.items.map((row) => row.held))

  const filteredAccounts = accounts.length === 1 ? accounts : accounts.filter((entry) =>
    `${entry.person.id} ${entry.person.name} ${entry.person.section}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  )
  const matched = filteredAccounts.includes(account)
  const activity = history
    .slice()
    .reverse()
    .filter((entry) =>
      `${entry.action} ${entry.student} ${personName(accounts, entry.student)} ${entry.target} ${personName(accounts, entry.target)} ${entry.period} ${entry.ref} ${entry.note} ${entry.id} ${entry.actor}`
        .toLowerCase()
        .includes(filter.toLowerCase()),
    )

  const dispatch = (command: Command) => {
    void send([command])
  }
  const choose = (action: string, entry: Transaction) => {
    const note = window.prompt(
      `${action} · ${personName(accounts, entry.student)} ${money(entry.cents)}\nEnter reason or verification details`,
    )
    if (note?.trim()) {
      dispatch({ action, parent: entry.id, note, period: entry.period })
    }
  }
  const handleSubmit = (event: FormEvent<HTMLFormElement>, action: string) => {
    event.preventDefault()
    const form = event.currentTarget
    void prepareLedgerCommand({
      form: new FormData(form), action, accounts, account, student, period, available,
    }).then((prepared) => {
      if (!form.isConnected) { return }
      confirmLedgerCommand(prepared, window.confirm, (command) => {
        void send([command], (id) => {
          form.reset()
          setLastPayment(action === 'cash' ? { id, change: prepared.changeCents ?? 0 } : undefined)
        })
      })
    }).catch((error: unknown) => {
      fail(error instanceof Error ? error.message : 'Unable to prepare this ledger action.')
    })
  }

  function closeReceipt() {
    setReceipt(undefined)
    requestAnimationFrame(() => {
      if (receipt) {
        document.getElementById('receipt-' + receipt.id)?.focus()
      }
    })
  }

  const queued = history.filter((entry) => pendingFor(entry, isFinance, p.id))
  const tabs = [
    'Accounts',
    'Activity',
    ...(isFinance || isRep ? ['Collections'] : []),
    ...(isFinance || p.admin ? ['Cases', 'Permissions'] : []),
    ...(canReport ? ['Reports'] : []),
    ...(isFinance ? ['Turnover', 'Imports'] : []),
  ]

  function selectTool(name: string) {
    setTab(name)
    setReceipt(undefined)
  }

  return (
    <>
      <nav className="ledger-tools no-print" aria-label="Finance tools">
        {tabs.map((name) => (
          <button
            type="button"
            aria-pressed={tab === name}
            key={name}
            onClick={() => selectTool(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      {!receipt && (
        <div className="ledger-context no-print">
          <span>{p.name} · {roleLabel(p)}</span>
          <label className="ledger-tool-picker">
            Finance tool
            <select value={tab} onChange={(event) => selectTool(event.target.value)}>
              {tabs.map((name) => (
                <option key={name} value={name}>
                  {name === 'Collections' && queued.length ? `Collections (${queued.length})` : name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="ledger-period-label">Clearance </span>semester
            <select aria-label="Clearance semester" value={period} onChange={(e) => setPeriod(e.target.value)}>
              {view.periods.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {!receipt && tab === 'Accounts' && matched && payment && lastPayment && (
        <div className="line no-print">
          <span>Last payment · {money(payment.cents)} · Change {money(lastPayment.change)}</span>
          <button id={'receipt-' + payment.id} type="button" onClick={() => setReceipt(payment)}>View receipt</button>
        </div>
      )}
      {receipt ? (
        <LedgerReceipt receipt={receipt} accounts={accounts} onBack={closeReceipt} />
      ) : (
        <>
          {tab === 'Accounts' && (
            <AccountsSection
              accounts={accounts} filteredAccounts={filteredAccounts} account={account} matched={matched}
              student={student} own={own} isFinance={isFinance} isRep={isRep}
              canReport={canReport} hasDesk={view.desk} period={period}
              due={due} held={held} available={available} search={search}
              onSearchChange={setSearch} onSelectStudent={setSelected}
              onDispatch={dispatch} onSubmit={handleSubmit} onFail={fail}
            />
          )}
          {tab === 'Collections' && (
            <CollectionsSection
              isFinance={isFinance} accounts={accounts} queued={queued}
              batch={batch} onBatchChange={setBatch} onSend={send}
              onDispatch={dispatch} onChoose={choose}
            />
          )}
          {tab === 'Cases' && (
            <CasesSection
              actor={p} isFinance={isFinance} accounts={accounts}
              history={history} onDispatch={dispatch} onChoose={choose}
            />
          )}
          {tab === 'Permissions' && (
            <PermissionsSection
              actor={p} isFinance={isFinance} accounts={accounts} onSubmit={handleSubmit}
            />
          )}
          {tab === 'Reports' && (
            <ReportsSection
              actor={p} isFinance={isFinance} accounts={accounts} period={period}
              gcash={view.gcash} onSubmit={handleSubmit} onDispatch={dispatch}
            />
          )}
          {tab === 'Turnover' && (
            <TurnoverSection
              actor={p} accounts={accounts} history={history} period={period} open={view.open}
              onSubmit={handleSubmit} onDispatch={dispatch}
            />
          )}
          {tab === 'Imports' && (
            <ImportsSection
              actorId={p.id} accounts={accounts} history={history} preview={preview}
              onPreviewChange={setPreview} onSend={send} onFail={fail}
            />
          )}
          {tab === 'Activity' && (
            <ActivitySection
              actorId={p.id} isFinance={isFinance} canReport={canReport} accounts={accounts}
              activity={activity} filter={filter} onFilterChange={setFilter}
              onSelectReceipt={setReceipt} onChoose={choose} onDispatch={dispatch} onFail={fail}
            />
          )}
        </>
      )}
    </>
  )
}
