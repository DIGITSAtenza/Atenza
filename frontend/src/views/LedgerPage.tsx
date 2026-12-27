import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../lib/api'
import { sampleBook } from '../lib/financeSample'
import { centavos } from '../lib/finance'
import { parseQrPayload } from '../lib/qr'
import { finance, isPayment, post, project, reporting, representative, sum } from '../../../shared/ledger'
import type { Command, View } from '../../../shared/ledger'
import './ledger.css'

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const money = (n: number) => php.format(n / 100)
const role = (p: View['p']) => (p.admin ? 'Administrator' : p.roles.join(', ') || 'Student')
const token = () => crypto.randomUUID()
const today = () => new Date().toISOString()
type Transaction = View['history'][number]

async function screenshot(file: File) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1000 / Math.max(image.width, image.height))
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return canvas.toDataURL('image/jpeg', 0.72)
}

export default function LedgerPage({ demo = false }: { demo?: boolean }) {
  const { profile } = useAuth()
  const [sample, setSample] = useState(sampleBook)
  const [view, setView] = useState<View | undefined>(() => (demo ? project(sample, '9999004') : undefined))
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const org = profile?.org_id
  useEffect(() => {
    if (demo || !org) {
      return
    }
    let active = true
    apiRequest<View>('/api/finance', { method: 'POST', body: JSON.stringify({ org }) })
      .then((result) => {
        if (active) {
          setView(result)
        }
      })
      .catch(() => {
        if (active) {
          setError('Couldn’t load payment records. Check your connection and refresh. If this continues, contact your treasurer.')
        }
      })
    return () => {
      active = false
    }
  }, [org, demo])
  function switchTo(id: string) {
    setView(project(sample, id))
    setError('')
    setStatus('')
  }
  async function send(commands: Command[]) {
    if (!view || busy || !commands.length) {
      return
    }
    setError('')
    setStatus('')
    setBusy(true)
    try {
      const request = token()
      if (demo) {
        const b = structuredClone(sample)
        commands.forEach((c, i) => post(b, view.p.id, c, `${request}:${i + 1}`, today()))
        setSample(b)
        setView(project(b, view.p.id))
      } else {
        if (!navigator.onLine) {
          throw new Error('Reconnect and refresh before recording a payment.')
        }
        setView(
          await apiRequest<View>('/api/finance', {
            method: 'POST',
            body: JSON.stringify({ org, request, commands, revision: view.revision }),
          }),
        )
      }
      setStatus(
        `Recorded ${commands.length} ${commands[0].action} ${commands.length === 1 ? 'entry' : 'entries'}. See Activity for details.`,
      )
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'Unable to save. Refresh and check Activity.')
    } finally {
      setBusy(false)
    }
  }
  const Container = demo ? 'main' : 'div'
  return (
    <Container className={demo ? 'ledger' : 'ledger campus-task campus-finance'}>
      <header className="admin-section no-print">
        <div className="task-heading">
          <h1>{demo ? 'Finance test desk' : 'Finance'}</h1>
          {demo && <Link to="/finance/desk">Signed-in workspace</Link>}
        </div>
        {demo && view ? (
          <>
            <p>Sample data only. Switch roles to continue a transaction. Reload to reset.</p>
            <label>
              Act as
              <select value={view.p.id} onChange={(e) => switchTo(e.target.value)}>
                {sample.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {role(p)} · {p.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <nav className="task-tabs" aria-label="Finance sections">
            <Link to="/finance">My charges</Link>
            <Link to="/finance/desk" aria-current="page">Payments &amp; clearance</Link>
          </nav>
        )}
      </header>
      {!demo && (
        <button type="button" className="btn btn-ghost no-print" disabled={busy} onClick={() => window.location.reload()}>
          Refresh records
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <div role="status">{busy ? 'Saving…' : status}</div>
      {view && (
        <fieldset disabled={busy}>
          <Desk key={view.p.id} v={view} send={send} fail={setError} />
        </fieldset>
      )}
    </Container>
  )
}

type Props = { v: View; send: (commands: Command[]) => Promise<void>; fail: (message: string) => void }
function Desk({ v, send, fail }: Props) {
  const { accounts, p, history } = v
  const f = finance(p),
    rep = representative(p),
    reports = reporting(p)
  const [tab, setTab] = useState('Accounts')
  const [selected, setSelected] = useState(
    accounts.find((a) => a.items.length && a.person.id !== p.id)?.person.id ?? p.id,
  )
  const [period, setPeriod] = useState(v.open[0] ?? v.periods[0] ?? '')
  const [receipt, setReceipt] = useState<Transaction>()
  const [search, setSearch] = useState('')
  const [batch, setBatch] = useState<string[]>([])
  const [preview, setPreview] = useState<Command[]>([])
  const [filter, setFilter] = useState('')
  const a = accounts.find((u) => u.person.id === selected) ?? accounts[0]
  if (!a) {
    return <p>No account available.</p>
  }
  const student = a.person.id,
    own = student === p.id
  const eligible = a.clearance.find((c) => c.period === period)
  const due = sum(a.items.map((d) => (d.kind === 'voluntary' ? 0 : d.dueCents)))
  const available = sum(a.items.map((d) => (d.kind === 'voluntary' ? 0 : d.available)))
  const held = sum(a.items.map((d) => d.held))
  const person = (id: string) => accounts.find((x) => x.person.id === id)?.person.name ?? id
  const list = accounts.filter((x) =>
    `${x.person.id} ${x.person.name} ${x.person.section}`.toLowerCase().includes(search.toLowerCase()),
  )
  const activity = history
    .slice()
    .reverse()
    .filter((x) =>
      `${x.action} ${x.student} ${person(x.student)} ${x.ref} ${x.note} ${x.id} ${x.actor}`
        .toLowerCase()
        .includes(filter.toLowerCase()),
    )
  const dispatch = (c: Command) => void send([c])
  const choose = (action: string, e: Transaction) => {
    const note = window.prompt(
      `${action} · ${person(e.student)} ${money(e.cents)}\nEnter reason or verification details`,
    )
    if (note?.trim()) {
      dispatch({ action, parent: e.id, note, period: e.period })
    }
  }
  function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void processForm(form, action)
  }
  async function processForm(form: FormData, action: string) {
    const field = (key: string) => String(form.get(key) ?? '')
    try {
      const cents = centavos(field('amount') || '0')
      const note = field('note')
      const item = field('debt')
      const limit = item ? (a.items.find((r) => r.id === item)?.available ?? 0) : available
      const change = action === 'cash' ? Math.max(0, cents - limit) : 0
      const file = form.get('proof')
      const proof = file && typeof file !== 'string' && file.size ? await screenshot(file) : undefined
      if (
        window.confirm(
          `${action} · ${person(student)} · ${money(cents - change)}${change ? ` · Return ${money(change)} change` : ''}?`,
        )
      ) {
        dispatch({
          action,
          student,
          period,
          debt: item,
          target: field('target'),
          cents: cents - change,
          ref: field('ref'),
          note,
          proof,
        })
      }
    } catch {
      fail('Check the image and enter a valid amount with up to two decimal places.')
    }
  }
  async function scan(file: File) {
    const { Html5Qrcode } = await import('html5-qrcode')
    const reader = new Html5Qrcode('finance-reader')
    const result = parseQrPayload(await reader.scanFile(file, false))
    reader.clear()
    if (!result || !accounts.some((x) => x.person.id === result.studentId)) {
      throw new Error('No match')
    }
    setSelected(result.studentId)
    setSearch('')
  }
  async function importFile(file: File) {
    setPreview([])
    if (file.size > 500_000) {
      throw new Error('Use a file under 500 KB.')
    }
    const lines = file.name.endsWith('.xlsx')
      ? await (await import('read-excel-file/browser')).readSheet(file)
      : (await file.text())
          .trim()
          .split(/\r?\n/)
          .map((s) => s.split(','))
    const refs = new Set(history.map((e) => e.ref))
    if (lines.length > 201 || lines[0]?.join(',') !== 'student,debt,pesos,reference') {
      throw new Error('Use the template header and up to 200 payments.')
    }
    const amounts = new Map<string, number>()
    setPreview(
      lines.slice(1).map((line, i) => {
        const [who, debt, value, ref] = line.map((x) =>
          String(x ?? '')
            .trim()
            .toUpperCase(),
        )
        const item = accounts.find((x) => x.person.id === who)?.items.find((r) => r.id.toUpperCase() === debt)
        const cents = centavos(value)
        const amount = (amounts.get(debt) ?? 0) + cents
        if (!item || !ref || !cents || refs.has(ref) || amount > item.available || who === p.id) {
          throw new Error(`Row ${i + 2}: check the student, debt ID, balance and duplicate references.`)
        }
        refs.add(ref)
        amounts.set(debt, amount)
        return { action: 'import', student: who, debt: item.id, cents, ref }
      }),
    )
  }
  async function excel() {
    const write = (await import('write-excel-file/browser')).default
    const lines = [
      ['Time', 'Reference', 'Student', 'Action', 'PHP', 'Actor', 'Note'],
      ...activity.map((e) => [e.at, e.id, e.student, e.action, String(e.cents / 100), e.actor, e.note]),
    ]
    await write(lines.map((line) => line.map((value) => ({ value, type: String })))).toFile('finance.xlsx')
  }
  const options = a.items.map((r) => (
    <option key={r.id} value={r.id} disabled={!r.available}>
      {r.title} · {money(r.available)}
    </option>
  ))
  const proofButton = (e: Transaction) =>
    e.hasProof &&
    (e.proof ? (
      <img src={e.proof} alt="Submitted evidence" style={{ maxWidth: '100%', maxHeight: 480 }} />
    ) : (
      <button type="button" onClick={() => dispatch({ action: 'evidence', parent: e.id })}>
        View evidence
      </button>
    ))
  const requestButtons = (e: Transaction) => (
    <>
      {proofButton(e)}
      {p.admin && e.action === 'appeal' && (
        <button type="button" onClick={() => choose('review', e)}>
          Review attendance
        </button>
      )}
      {f && (
        <>
          <button type="button" onClick={() => choose(e.endorsed ? 'approve' : 'endorse', e)}>
            {e.endorsed ? 'Final approval' : 'Endorse'}
          </button>
          <button type="button" onClick={() => choose('deny', e)}>
            Deny
          </button>
        </>
      )}
    </>
  )
  const queued = history.filter((e) => pendingFor(e, f, p.id))
  const clearance = accounts.filter((x) => x.clearance.some((c) => c.period === period && c.eligible))
  const names = [
    'Accounts',
    'Activity',
    ...(f || rep ? ['Collections'] : []),
    ...(f || p.admin ? ['Cases', 'Permissions'] : []),
    ...(reports ? ['Reports'] : []),
    ...(f ? ['Turnover', 'Imports'] : []),
  ]
  return (
    <>
      <nav className="no-print" aria-label="Finance tools">
        {names.map((n) => (
          <button
            type="button"
            aria-pressed={tab === n}
            key={n}
            onClick={() => {
              setTab(n)
              setReceipt(undefined)
            }}
          >
            {n}
          </button>
        ))}
      </nav>
      {!receipt && (
        <div className="line no-print">
          <span>
            {p.name} · {role(p)}
          </span>
          <label>
            Clearance semester
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              {v.periods.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {receipt ? (
        <section className="admin-section">
          <h2>DIGITS · {isPayment(receipt) ? 'Payment acknowledgment' : 'Transaction details'}</h2>
          <p>
            {person(receipt.student)} · {receipt.student}
          </p>
          <p>
            {receipt.at} · {receipt.action} · {receipt.actor}
          </p>
          <p>{receipt.id}</p>
          {receipt.parts.map((part) => (
            <p key={part.debt}>
              {accounts.find((x) => x.person.id === receipt.student)?.items.find((r) => r.id === part.debt)
                ?.title ?? part.debt}{' '}
              · {money(part.cents)}
            </p>
          ))}
          <strong>
            {money(receipt.cents)} · {receipt.ref || 'Cash'}
          </strong>
          <div className="no-print">
            <button type="button" onClick={() => window.print()}>
              Print / PDF
            </button>
            <button type="button" onClick={() => setReceipt(undefined)}>
              Back
            </button>
          </div>
        </section>
      ) : (
        <>
          {tab === 'Accounts' && (
            <>
              {accounts.length > 1 && (
                <section className="admin-section no-print">
                  <div className="fields">
                    <label>
                      Find by ID, name or section
                      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </label>
                    <label>
                      Identify by QR
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            void scan(file).catch(() => fail('QR not recognized. Search by student ID.'))
                          }
                        }}
                      />
                    </label>
                  </div>
                  <div id="finance-reader" />
                  <label>
                    Account
                    <select
                      value={list.some((x) => x.person.id === student) ? student : ''}
                      onChange={(e) => {
                        setSelected(e.target.value)
                        setSearch('')
                      }}
                    >
                      <option disabled value="">
                        Select a match
                      </option>
                      {list.map((x) => (
                        <option key={x.person.id} value={x.person.id}>
                          {x.person.id} · {x.person.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </section>
              )}
              <section className="admin-section">
                <h2>{a.person.name}</h2>
                <p>
                  {student} · {a.person.section}
                </p>
                {(reports || own || v.desk) && (
                  <strong>
                    {eligible?.attendanceHold ? 'Pending attendance review' : eligible?.eligible ? 'Financially cleared' : 'Not cleared'} ·{' '}
                    {eligible?.released ? 'Paper released' : 'Paper not released'}
                  </strong>
                )}
                {(own || reports || rep) && (
                  <>
                    <p>
                      Required {money(due)} · Pending {money(held)} · Available to pay {money(available)}
                    </p>
                    {a.items.map((r) => (
                      <article key={r.id}>
                        <div className="line">
                          <strong>{r.title}</strong>
                          <strong>
                            {money(r.dueCents)} {r.kind === 'voluntary' ? 'optional' : 'remaining'}
                          </strong>
                        </div>
                        <small>
                          {r.period} · {r.kind} · Paid {money(r.paid)} · Waived {money(r.waived)} · Pending{' '}
                          {money(r.held)} {r.cancelled ? '· Cancelled' : ''} {r.due ? `· Due ${r.due}` : ''}
                        </small>
                        {f && (
                          <div>
                            <small>Debt ID: {r.id}</small>
                          </div>
                        )}
                      </article>
                    ))}
                    <button type="button" onClick={() => window.print()}>
                      Print statement
                    </button>
                  </>
                )}
                {v.desk && !own && (
                  <button
                    type="button"
                    disabled={!eligible?.eligible || eligible.released}
                    onClick={() => {
                      if (window.confirm(`Release ${period} paper to ${a.person.name}?`)) {
                        dispatch({ action: 'release', period, student })
                      }
                    }}
                  >
                    Confirm paper released
                  </button>
                )}
              </section>
              {(own || f || rep) && a.items.length > 0 && (
                <section className="admin-section no-print" key={student}>
                  <h2>
                    {own ? 'Submit GCash transfer' : rep ? 'Record pending collection' : 'Collect cash'}
                  </h2>
                  <form onSubmit={(e) => submit(e, own ? 'gcash' : rep ? 'collect' : 'cash')}>
                    <label>
                      Apply to
                      <select name="debt">
                        {(!rep || own) && <option value="">Required charges · oldest first</option>}
                        {options}
                      </select>
                    </label>
                    <label>
                      {f && !own ? 'Cash tendered' : 'Amount'} (₱)
                      <input
                        name="amount"
                        inputMode="decimal"
                        required
                        placeholder={String(available / 100)}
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
                      {own ? 'Submit for verification' : rep ? 'Record collection' : 'Confirm cash received'}
                    </button>
                  </form>
                  {own && (
                    <details>
                      <summary>Request an exemption, appeal or report a missing payment</summary>
                      <form onSubmit={(e) => submit(e, String(new FormData(e.currentTarget).get('kind')))}>
                        <label>
                          Request
                          <select name="kind">
                            <option value="dispute">Missing payment</option>
                            <option value="appeal">Sanction appeal</option>
                            <option value="exempt">Exemption</option>
                          </select>
                        </label>
                        <label>
                          Charge<select name="debt">{options}</select>
                        </label>
                        <label>
                          Amount (₱)
                          <input name="amount" required />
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
          )}
          {tab === 'Collections' && (
            <section className="admin-section">
              <h2>{f ? 'Verify collections' : 'Submit remittance'}</h2>
              <p>
                {queued.length} pending · {money(sum(queued.map((e) => e.cents)))}
              </p>
              {queued.map((e) => (
                <article key={e.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={batch.includes(e.id)}
                      onChange={() =>
                        setBatch(batch.includes(e.id) ? batch.filter((id) => id !== e.id) : [...batch, e.id])
                      }
                    />{' '}
                    {person(e.student)} · {money(e.cents)} · {e.action} · {e.ref || person(e.actor)}
                  </label>
                  <p>
                    {e.note} · {e.at}
                  </p>
                  {proofButton(e)}
                  {f && (
                    <button type="button" onClick={() => choose('reject', e)}>
                      Reject with reason
                    </button>
                  )}
                </article>
              ))}
              <button
                type="button"
                disabled={!batch.length}
                onClick={() => {
                  const ref = token(),
                    expected = sum(queued.map((e) => (batch.includes(e.id) ? e.cents : 0)))
                  if (
                    window.confirm(
                      `${f ? 'Verified against counted cash or receiving account' : 'Submit remittance'} · ${money(expected)}?`,
                    )
                  ) {
                    void send(batch.map((parent) => ({ action: f ? 'confirm' : 'submit', parent, ref })))
                    setBatch([])
                  }
                }}
              >
                {f ? 'Confirm selected' : 'Submit selected'}
              </button>
            </section>
          )}
          {tab === 'Cases' && (
            <section className="admin-section">
              <h2>Open requests</h2>
              {history.map(
                (e) =>
                  e.unresolved && (
                    <article key={e.id}>
                      {person(e.student)} · {e.action} · {money(e.cents)}
                      <p>{e.note}</p>
                      {requestButtons(e)}
                    </article>
                  ),
              )}
            </section>
          )}
          {tab === 'Permissions' && (
            <section className="admin-section">
              <h2>Assignments</h2>
              {p.admin && (
                <form onSubmit={(e) => submit(e, 'desk')}>
                  <label>
                    Clearance desk
                    <select name="target">
                      {accounts.map((x) => (
                        <option key={x.person.id} value={x.person.id}>
                          {x.person.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Permission />
                </form>
              )}
              {f && (
                <form onSubmit={(e) => submit(e, 'grant')}>
                  <label>
                    Representative
                    <select name="target">
                      {accounts.map(
                        (x) =>
                          representative(x.person) && (
                            <option key={x.person.id} value={x.person.id}>
                              {x.person.name}
                            </option>
                          ),
                      )}
                    </select>
                  </label>
                  <label>
                    Campaign
                    <select name="debt">
                      {[
                        ...new Map(
                          accounts.flatMap((x) => x.items.map((r) => [r.campaign, r] as const)),
                        ).values(),
                      ].map(
                        (r) =>
                          r.kind !== 'sanction' && (
                            <option key={r.campaign} value={r.campaign}>
                              {r.period} · {r.title}
                            </option>
                          ),
                      )}
                    </select>
                  </label>
                  <Permission />
                </form>
              )}
            </section>
          )}
          {tab === 'Reports' && (
            <section className="admin-section">
              <h2>Reconciliation</h2>
              <p>
                {clearance.length} cleared ·{' '}
                {clearance.filter((x) => x.clearance.some((c) => c.period === period && c.released)).length}{' '}
                released
              </p>
              <p>
                GCash {money(v.gcash)} · Officer cash {money(sum(accounts.map((x) => x.held)))}
              </p>
              {accounts.map((x) => (
                <article key={x.person.id}>
                  {x.person.name} · {x.person.section} {finance(x.person) && `· Cash ${money(x.held)}`}
                  <p>
                    Required balance{' '}
                    {money(sum(x.items.map((r) => (r.kind === 'voluntary' ? 0 : r.dueCents))))} · Pending{' '}
                    {money(sum(x.items.map((r) => r.held)))}
                  </p>
                </article>
              ))}
              {f && (
                <>
                  <form onSubmit={(e) => submit(e, 'reconcile')}>
                    <label>
                      Counted balance
                      <select name="target">
                        <option value={p.id}>My cash</option>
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
                  <button type="button" onClick={() => dispatch({ action: 'publish' })}>
                    Publish collection total
                  </button>
                </>
              )}
              <button type="button" onClick={() => window.print()}>
                Print / PDF
              </button>
            </section>
          )}
          {tab === 'Turnover' && (
            <section className="admin-section">
              <h2>Cash turnover</h2>
              <form onSubmit={(e) => submit(e, 'transfer')}>
                <label>
                  Receiving officer
                  <select name="target">
                    {accounts.map(
                      (x) =>
                        finance(x.person) &&
                        x.person.id !== p.id && (
                          <option key={x.person.id} value={x.person.id}>
                            {x.person.name}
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
                (e) =>
                  e.action === 'transfer' &&
                  !e.accepted &&
                  e.target === p.id && (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => dispatch({ action: 'accept', parent: e.id })}
                    >
                      Accept {money(e.cents)} from {person(e.actor)}
                    </button>
                  ),
              )}
              <h2>Semester close</h2>
              {p.roles.includes('Treasurer') && (
                <form onSubmit={(e) => submit(e, 'close')}>
                  <label>
                    Reconciliation notes
                    <input required name="note" />
                  </label>
                  <button type="submit">Request closure</button>
                </form>
              )}
              {p.roles.includes('Auditor') &&
                history.map(
                  (e) =>
                    e.action === 'close' &&
                    e.period === period && (
                      <button
                        type="button"
                        key={e.id}
                        onClick={() => dispatch({ action: 'sign', period, parent: e.id })}
                      >
                        Sign closure · {e.note}
                      </button>
                    ),
                )}
            </section>
          )}
          {tab === 'Imports' && (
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
                      void importFile(file).catch((error: unknown) =>
                        fail(error instanceof Error ? error.message : 'Check your file.'),
                      )
                    }
                  }}
                />
              </label>
              {preview.map((e) => (
                <p key={e.ref}>
                  {e.student} · {e.debt} · {money(e.cents ?? 0)} · {e.ref}
                </p>
              ))}
              <button
                type="button"
                disabled={!preview.length}
                onClick={() => {
                  void send(preview)
                  setPreview([])
                }}
              >
                Approve {preview.length} records
              </button>
            </section>
          )}
          {tab === 'Activity' && (
            <section className="admin-section">
              <h2>Activity & receipts</h2>
              <label>
                Search transactions
                <input value={filter} onChange={(e) => setFilter(e.target.value)} />
              </label>
              <button type="button" onClick={() => window.print()}>
                Print / PDF
              </button>
              {reports && (
                <button
                  type="button"
                  onClick={() => void excel().catch(() => fail('Export failed. Try printing.'))}
                >
                  Excel
                </button>
              )}
              {activity.map((e) => (
                <article key={e.id}>
                  <strong>
                    {e.action} · {person(e.student)} {money(e.cents)}
                  </strong>
                  <p>
                    {e.at} · {person(e.actor)} · {e.note} {e.ref} {e.pending ? '· Pending verification' : ''}{' '}
                    {e.approved ? '· Approved' : ''}
                  </p>
                  <small>{e.id}</small>
                  {isPayment(e) && (
                    <div>
                      <button type="button" onClick={() => setReceipt(e)}>
                        Receipt
                      </button>
                      {f && e.student !== p.id && e.action !== 'import' && (
                        <>
                          <button type="button" onClick={() => choose('refund', e)}>
                            Refund
                          </button>
                          <button type="button" onClick={() => choose('reverse', e)}>
                            Reverse
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {e.student === p.id && e.action === 'refund' && e.approved && (
                    <button type="button" onClick={() => dispatch({ action: 'ack', parent: e.id })}>
                      Acknowledge refund
                    </button>
                  )}
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </>
  )
}
function Permission() {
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
function pendingFor(e: Transaction, f: boolean, id: string) {
  return (
    e.pending &&
    (f ? (e.action === 'gcash' || e.submitted) && e.student !== id : e.actor === id && !e.submitted)
  )
}
