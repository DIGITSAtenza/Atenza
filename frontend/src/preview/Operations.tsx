import { useEffect, useState } from 'react'
import { BadgeCheck, Check, Clock3, ScanLine, Wallet } from 'lucide-react'
import {
  assigned,
  child,
  finance,
  pending,
  releaseRole,
  representative,
  rows,
  standing,
  sum,
} from '../../../shared/ledger'
import type { Book, Command, Person } from '../../../shared/ledger'
import { centavos } from '../lib/finance'
import { displayMoney, student, term } from './model'

export function Payments({
  book,
  actor,
  execute,
}: {
  book: Book
  actor: Person
  execute: (commands: Command[]) => void
}) {
  const [review, setReview] = useState<Command[]>([])
  const [amount, setAmount] = useState('')
  const [detail, setDetail] = useState(false)
  const [message, setMessage] = useState('')
  const isFinance = finance(actor),
    isRep = representative(actor),
    desk = releaseRole(book, actor)
  const canCollect = isRep || isFinance
  const [manage, setManage] = useState(canCollect || desk)
  const target = manage ? student : actor.id
  const items = rows(book, target).filter((r) => !manage || isFinance || (isRep && assigned(book, actor, r)))
  const required = items.filter((r) => r.kind !== 'voluntary')
  const available = sum(required.map((r) => r.available))
  const state = standing(book, target, term)
  const cash = book.log.filter((e) => pending(book, e) && e.student === target)
  const unsubmitted = cash.filter((e) => e.actor === actor.id && !child(book, e.id, 'submit'))
  const remitted = cash.filter((e) => child(book, e.id, 'submit'))
  const [selected, setSelected] = useState('D11')
  const receipts = book.log.filter((e) => ['cash', 'confirm'].includes(e.action) && e.student === target)
  const myAccount = !manage || isFinance
  function collect() {
    const cents = /^\d{1,6}(\.\d{1,2})?$/.test(amount) ? centavos(amount) : 0
    const limit = isRep ? (items.find((r) => r.id === selected)?.available ?? 0) : available
    if (!cents || cents > limit) {
      setMessage(`Enter an amount between ₱0.01 and ${displayMoney(limit / 100)}.`)
      return
    }
    setMessage('')
    setReview([{ action: isRep ? 'collect' : 'cash', student, cents, debt: isRep ? selected : '' }])
  }
  return (
    <>
      {(desk || canCollect) && (
        <div className="filters">
          {[false, true].map((work) => (
            <button
              type="button"
              key={String(work)}
              aria-pressed={manage === work}
              onClick={() => {
                setManage(work)
                setMessage('')
                setReview([])
                setAmount('')
              }}
            >
              {work ? (desk ? 'Clearance desk' : 'Collections') : 'My finances'}
            </button>
          ))}
        </div>
      )}
      <section className="panel pad stack">
        <h2>{manage ? 'Ana Santos · 9999001' : 'My finances'}</h2>
        {manage && desk ? (
          <>
            <h3>
              {state.released
                ? 'Paper released'
                : state.eligible
                  ? 'Financially cleared'
                  : state.review
                    ? 'Pending verification'
                    : 'Not cleared'}
            </h3>
            <button
              type="button"
              className="primary"
              disabled={!state.eligible || state.released}
              onClick={() => setReview([{ action: 'release', student, period: term }])}
            >
              Confirm paper released
            </button>
          </>
        ) : (
          <>
            <div className="balance">
              <Wallet /> {manage && isRep ? 'Assigned balance' : 'Outstanding balance'}
              <strong>{displayMoney(sum(required.map((r) => r.dueCents)) / 100)}</strong>
              <span>
                Pending {displayMoney(sum(required.map((r) => r.held)) / 100)} · Available to pay{' '}
                {displayMoney(available / 100)}
              </span>
            </div>
            <button type="button" className="line" onClick={() => setDetail(!detail)} aria-expanded={detail}>
              {detail ? 'Hide breakdown' : 'View breakdown'} <span>{items.length} items</span>
            </button>
            {detail &&
              items.map((r) => (
                <div className="line" key={r.id}>
                  <span>
                    {r.title}
                    {r.kind === 'voluntary' ? ' · Optional' : ''}
                  </span>
                  <b>{displayMoney(r.dueCents / 100)}</b>
                </div>
              ))}
            {myAccount && (
              <p className="row">
                <BadgeCheck />
                {state.released
                  ? 'Paper released'
                  : state.eligible
                    ? 'Financially cleared'
                    : state.review
                      ? 'Pending verification'
                      : 'Not cleared'}
              </p>
            )}
            {manage && canCollect && (
              <>
                {isRep && (
                  <label>
                    Collection
                    <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                      {items.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title} · {displayMoney(r.available / 100)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Cash received (₱)
                  <input
                    type="text"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={isRep ? '50' : String(available / 100)}
                  />
                </label>
                <button type="button" className="primary" disabled={!available} onClick={collect}>
                  Review payment
                </button>
                {!!unsubmitted.length && (
                  <button
                    type="button"
                    className="soft"
                    onClick={() =>
                      setReview(unsubmitted.map((e) => ({ action: 'submit', parent: e.id, ref: 'PREVIEW' })))
                    }
                  >
                    Submit remittance
                  </button>
                )}
                {isFinance && !!remitted.length && (
                  <button
                    type="button"
                    className="soft"
                    onClick={() =>
                      setReview(remitted.map((e) => ({ action: 'confirm', parent: e.id, cents: e.cents })))
                    }
                  >
                    Verify remittance · {displayMoney(sum(remitted.map((e) => e.cents)) / 100)}
                  </button>
                )}
              </>
            )}
            {myAccount &&
              receipts.map((e) => (
                <details key={e.id}>
                  <summary>Receipt · {displayMoney(e.cents / 100)}</summary>
                  <p>{e.id}</p>
                  {e.parts.map((part) => (
                    <p key={part.debt}>
                      {items.find((r) => r.id === part.debt)?.title} · {displayMoney(part.cents / 100)}
                    </p>
                  ))}
                </details>
              ))}
          </>
        )}
        {review.length > 0 && (
          <section className="review stack">
            <h3>Review · Ana Santos</h3>
            <p>
              {review[0].action === 'release'
                ? 'Release the clearance paper?'
                : `Confirm ${review[0].action} · ${displayMoney(sum(review.map((e) => e.cents ?? book.log.find((l) => l.id === e.parent)?.cents ?? 0)) / 100)}`}
            </p>
            <div className="row">
              <button type="button" className="soft" onClick={() => setReview([])}>
                Go back
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  execute(review)
                  setReview([])
                  setAmount('')
                  setMessage('Recorded in this preview.')
                }}
              >
                Confirm
              </button>
            </div>
          </section>
        )}
        <p role="status">{message}</p>
      </section>
    </>
  )
}

export function Scanner() {
  const [seconds, setSeconds] = useState(0)
  const [offline, setOffline] = useState(false)
  const [queued, setQueued] = useState(false)
  const [outcome, setOutcome] = useState('')
  useEffect(() => {
    if (!seconds) {
      return
    }
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [seconds])
  return (
    <section className="panel pad stack">
      <h2>IT Week · AM Time In</h2>
      <label className="row">
        <input
          type="checkbox"
          checked={offline}
          onChange={() => {
            setOffline(!offline)
            if (offline && queued) {
              setQueued(false)
              setOutcome('Synced · 1 recorded')
            }
          }}
        />{' '}
        Simulate offline
      </label>
      <div className="scanner stack">
        <ScanLine size={96} />
        <strong role="status">{outcome || 'Ready for a sample ID'}</strong>
        {queued && <span>1 pending upload</span>}
        {outcome && <p>Ana Santos · 9999001</p>}
      </div>
      <button
        type="button"
        className="primary"
        disabled={seconds > 0}
        onClick={() => {
          if (!outcome && offline) { setQueued(true) }
          setOutcome(outcome ? 'Duplicate scan' : offline ? 'Saved offline' : 'Attendance recorded')
          setSeconds(3)
        }}
      >
        {seconds ? (
          <>
            <Clock3 /> Ready in {seconds} seconds
          </>
        ) : (
          <>
            <Check /> Simulate scan
          </>
        )}
      </button>
    </section>
  )
}
