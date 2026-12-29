import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { grid2, input } from '../lib/ui'
import { ActionFeedback } from '../components/ActionFeedback'
import { AssessmentConfirmation } from '../features/financial-assessments/AssessmentConfirmation'
import { date, label, money, total } from '../features/financial-assessments/model'
import { useFinancialAssessments } from '../features/financial-assessments/useFinancialAssessments'

export default function FinancePage() {
  const { profile } = useAuth()
  return profile ? <Finance key={`${profile.org_id}:${profile.id}`} org={profile.org_id} /> : null
}

function Finance({ org }: { org: number }) {
  const { data, period, mine, campaigns, events, setSelected, submit, pending, confirm,
    cancel, busy, loading, saving, refresh, recovery, acknowledge, message, error } = useFinancialAssessments(org)

  return (
    <div className="campus-task campus-finance">
      <div className="task-heading">
        <h1>Finance</h1>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={loading || saving}
          onClick={() => void refresh()}
        >
          Refresh
        </button>
      </div>
      <nav className="task-tabs" aria-label="Finance sections">
        <Link to="/finance" aria-current="page">My charges</Link>
        <Link to="/finance/desk">Payments &amp; clearance</Link>
      </nav>
      <ActionFeedback pending={saving ? 'Saving…' : loading ? 'Refreshing charges…' : undefined}
        notice={message} error={recovery === 'saved' && error ? message + ' Refresh to see the latest charges.' : error} />
      {recovery === 'unknown' && <p role="alert">Change unconfirmed. Refresh and check records before trying again.</p>}
      {recovery === 'review' && (
        <div className="task-paper">
          <p>Check whether the change is already listed before submitting again.</p>
          <button type="button" className="btn btn-ghost" disabled={loading || !!error} onClick={acknowledge}>
            I checked the records
          </button>
        </div>
      )}
      {pending && period && (
        <AssessmentConfirmation command={pending.command} period={period} cancel={cancel} confirm={() => void confirm()} />
      )}
      {data && !period && <p>No semesters available. Ask your administrator to check enrollment.</p>}
      {data && period && (
        <>
          <section className="admin-section">
            <div className="section-header">
              <h2>Semester charges</h2>
              <label>
                Semester{' '}
                <select
                  disabled={busy}
                  value={period.id}
                  onChange={e => setSelected(e.target.value)}
                >
                  {data.periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {label(p)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="small muted">
              {date(period.starts)} – {date(period.ends)}
            </p>
            <div className="charge-total">
              <span>Required before payments</span>
              <strong>{money(total(mine))}</strong>
            </div>
            {mine
              .filter((c) => c.kind !== 'voluntary')
              .map((c) => (
                <p key={c.id} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {c.title} {c.deadline && <small>· Due {date(c.deadline)}</small>}
                  </span>
                  <span>{money(c.cents)}</span>
                </p>
              ))}
            {period.enrolled && period.regular && !period.opened && (
              <p>Upcoming: ₱50 membership fee at clearance.</p>
            )}
            {mine
              .filter((c) => c.kind === 'voluntary')
              .map((c) => (
                <p key={c.id}>
                  {c.title} · {money(c.cents)} suggested · Voluntary, excluded from charges
                </p>
              ))}
            {data.periods.length > 1 && (
              <p>
                Required across all semesters: <strong>{money(total(data.mine))}</strong>
              </p>
            )}
            <p className="small muted">
              Required balances affect semester clearance. You can still attend events.
            </p>
            <Link className="btn btn-primary" to="/finance/desk">Check balance and payments</Link>
          </section>
          {data.finance && period.regular && (
            <section className="admin-section">
              <h2>Semester clearance</h2>
              {period.opened ? (
                <p>Membership collection is open.</p>
              ) : (
                <>
                  <p>Open at semester end to issue the ₱50 membership fee to eligible students.</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || period.starts > data.today}
                    onClick={() => void submit('open')}
                  >
                    Open clearance
                  </button>
                </>
              )}
            </section>
          )}
          {data.organizer && (
            <section className="admin-section">
              <h2>Propose an event contribution</h2>
              <p className="small muted">
                Events are free by default. A finance officer must approve each proposal.
              </p>
              {!events.length ? (
                <p>
                  No available events for this semester. <Link to="/events">Manage events</Link>
                </p>
              ) : (
                <form
                  key={period.id}
                  onSubmit={(e) => {
                    e.preventDefault()
                    void submit('propose', undefined, e.currentTarget)
                  }}
                >
                  <fieldset className="m-0 grid min-w-0 gap-3 border-none p-0" disabled={busy}>
                    <label>
                      Event
                      <select className={input} required name="event" defaultValue="">
                        <option value="">Choose an event</option>
                        {events.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.title} · {date(e.date)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className={grid2}>
                      <label>
                        Contribution
                        <select className={input} name="kind">
                          <option value="required">Required</option>
                          <option value="voluntary">Voluntary</option>
                        </select>
                      </label>
                      <label>
                        Applies to
                        <select className={input} name="audience">
                          <option value="everyone">All enrolled on event date</option>
                          <option value="participants">Participants with attendance scans</option>
                        </select>
                      </label>
                      <label>
                        Amount (₱)
                        <input
                          className={input}
                          name="amount"
                          required
                          inputMode="decimal"
                          pattern="[0-9]+([.][0-9]{1,2})?"
                          maxLength={11}
                          title="Use pesos with up to two decimal places"
                        />
                      </label>
                      <label>
                        Deadline
                        <input className={input} name="deadline" required type="date" min={data.today} />
                      </label>
                    </div>
                    <button type="submit" className="btn btn-primary">
                      Submit for approval
                    </button>
                  </fieldset>
                </form>
              )}
            </section>
          )}
          {(data.finance || data.organizer) && (
            <section className="admin-section">
              <h2>Semester collections</h2>
              {!campaigns.length && <p>No collections proposed yet.</p>}
              {campaigns.map((c) => (
                <article key={c.id} className="border-x-0 border-t-0 border-b border-solid border-line py-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong>
                      {c.title} · {money(c.cents)}
                    </strong>
                    <span className="capitalize">{c.state}</span>
                  </div>
                  <p>
                    {c.kind === 'voluntary' ? 'Voluntary' : 'Required'} ·{' '}
                    {c.audience === 'everyone' ? 'All enrolled' : 'Participants only'} ·{' '}
                    {date(c.effective_on)}
                    {c.deadline && ` · Due ${date(c.deadline)}`}
                  </p>
                  {data.finance && c.state === 'pending' && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy}
                        onClick={() => void submit('approve', c)}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={busy}
                        onClick={() => void submit('decline', c)}
                      >
                        Decline
                      </button>
                    </div>
                  )}
                  {c.state === 'approved' && c.kind !== 'voluntary' && (
                    <>
                      <p>{c.issued} charges issued</p>
                      {data.finance && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={busy}
                          onClick={() => void submit('sync', c)}
                        >
                          Check new enrollments and scans
                        </button>
                      )}
                    </>
                  )}
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  )
}
