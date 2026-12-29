import { ActionFeedback } from '../components/ActionFeedback'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { canManageSanctions } from '../lib/types'
import { manilaTimestamp } from '../lib/attendanceDate'
import { balance, sanctionReport, statusLabel } from '../lib/sanctionReport'
import { tableWrap } from '../lib/ui'
import { FINANCE_ENABLED } from '../lib/features'
import Modal from '../components/Modal'
import { loadManagementEvents } from '../features/events/management'
import type { ManagementEvent } from '../features/events/management'
import { useSanctions } from '../features/sanctions/useSanctions'
import { request } from '../features/sanctions/queries'
import { execute, labels, operations } from '../features/sanctions/operations'
import type { Operation, Preview, Sanction, Scope } from '../features/sanctions/types'

const pesos = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'})
const money = (cents:number) => pesos.format(cents / 100)
type Dialog = { preview:Preview; event:string } | { row:Sanction; action:Operation }

export default function SanctionsPage() {
  const {profile,roles,user} = useAuth()
  if (!profile) { return null }
  const manage = canManageSanctions(profile,roles)
  return <Workspace key={JSON.stringify([user?.id,profile.id,profile.org_id,roles,manage])}
    org={profile.org_id} actor={profile.id} manage={manage} />
}

function Workspace(scope:Scope) {
  const {org,actor,manage} = scope
  const [params] = useSearchParams()
  const [filter,setFilter] = useState(params.get('event') ?? '')
  const [search,setSearch] = useState(params.get('student') ?? '')
  const [status,setStatus] = useState('')
  const [event,setEvent] = useState('')
  const [events,setEvents] = useState<ManagementEvent[]>([])
  const [eventError,setEventError] = useState(false)
  const [reload,setReload] = useState(0)
  const [dialog,setDialog] = useState<Dialog>()
  const [note,setNote] = useState('')
  const [limit,setLimit] = useState(50)
  const {data,error,busy,notice,run,refresh} = useSanctions(scope)
  useEffect(() => {
    if (!manage) { return }
    const controller = new AbortController()
    void loadManagementEvents(org,controller.signal).then(result => {
      if (controller.signal.aborted) { return }
      setEventError(Boolean(result.error))
      setEvents(result.data ?? [])
    })
    return () => controller.abort()
  },[org,manage,reload])

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (data?.rows ?? []).filter(row => (!filter || row.event_id === filter) &&
      (!status || statusLabel(row) === status) &&
      [row.student_id,row.name,row.sanction_id,row.events?.event_name].some(value => value?.toLowerCase().includes(term)))
  },[data,filter,search,status])
  const totals = useMemo(() => sanctionReport(rows),[rows])
  const statuses = new Set<string>(data?.rows.map(statusLabel))
  if (status) { statuses.add(status) }

  function preview() {
    void run(event,async signal => {
      const result = await request<Preview>(scope,'sanction_generation',{p_event:event},signal)
      if (!signal.aborted) { setDialog({preview:result,event}) }
      return ''
    })
  }
  function confirm() {
    if (!dialog || busy) { return }
    setDialog(undefined)
    if ('preview' in dialog) {
      void run(dialog.event,async signal => {
        const result = await request<{generated:number}>(scope,'sanction_generation',{
          p_event:dialog.event,p_expected:dialog.preview.token,
        },signal)
        return `Generated ${result.generated} sanctions for ${dialog.preview.name}.`
      })
    } else {
      void run(dialog.row.event_id,signal => execute(scope,dialog.row,dialog.action,note.trim(),signal))
    }
  }

  return <div className="campus-task campus-management">
    <section className="task-heading">
      <div><h1>{manage ? 'Sanctions' : 'My sanctions'}</h1>
        <p className="welcome-sub">₱50 for each missed or incomplete event, subject to exemptions.</p></div>
      <div className="header-actions">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => {refresh(); setReload(n => n+1)}}>Refresh</button>
        {manage && <Link className="btn btn-ghost" to="/analytics?view=sanctions">Sanctions analytics</Link>}
        {FINANCE_ENABLED && <Link className="btn btn-ghost" to="/finance/desk">Finance desk</Link>}
      </div>
    </section>
    <ActionFeedback error={error} notice={notice} pending={busy ? 'Checking records…' : undefined} />
    {!FINANCE_ENABLED && data?.access === 'treasury' && (
      <p className="task-paper">Payments, reversals and refunds are unavailable while finance is disabled.</p>
    )}
    {manage && <section className="task-paper">
      <h2>Generate sanctions</h2>
      <div className="header-actions">
        <label className="form-group">Completed event
          <select value={event} disabled={busy} onChange={e => setEvent(e.target.value)}>
            <option value="">Choose an event</option>
            {events.filter(e => e.status === 'completed').map(e => <option key={e.id} value={e.event_id}>{e.event_name} · {e.event_date}</option>)}
          </select>
        </label>
        <button className="btn btn-primary" type="button" disabled={busy || !event || !data} onClick={preview}>Preview sanctions</button>
      </div>
      {eventError && <p role="alert">Could not load events. Refresh to try again.</p>}
    </section>}
    <section className="task-paper">
      <div className="section-header"><h2>Sanction history</h2><strong>{money(totals.outstanding)} outstanding</strong></div>
      <div className="header-actions">
        <label className="form-group">Search
          <input type="search" value={search} placeholder={manage ? 'Student, event or sanction ID' : 'Event or sanction ID'} onChange={e => setSearch(e.target.value)} />
        </label>
        <label className="form-group">Status
          <select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>
            {[...statuses].map(label => <option key={label}>{label}</option>)}
          </select>
        </label>
        {manage && <label className="form-group">Event
          <select value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All events</option>
            {events.map(e => <option key={e.id} value={e.event_id}>{e.event_name} · {e.event_date}</option>)}
          </select>
        </label>}
      </div>
      {!data ? !error && <p role="status">Loading sanctions…</p> : !rows.length ? <p>No matching sanctions.</p> : <>
        <p className="small muted">{rows.length} matching records · {money(totals.collected)} collected · {money(totals.pending)} pending reconciliation</p>
        <div className={tableWrap} role="region" aria-label="Sanction history" tabIndex={0}>
          <table className="admin-table"><thead><tr>
            <th>Event and sanction</th>{manage && <th>Student</th>}<th>Status</th><th>Balance</th><th>Details</th>
          </tr></thead>
          <tbody>{rows.slice(0,limit).map(row => <tr key={row.id}>
            <td><strong>{row.events?.event_name}</strong><br />{row.events?.event_date}<br />{row.sanction_id}<br />{row.reason}</td>
            {manage && <td>{row.name}<br />{row.student_id}</td>}
            <td>{statusLabel(row)}{row.paidAt && <p>Payment recorded {manilaTimestamp(row.paidAt)}</p>}
              {row.locked && <p>Pending Finance decision</p>}</td>
            <td>{money(balance(row).outstanding)}<br /><small>Original {pesos.format(Number(row.amount))}</small></td>
            <td>
              <Link to={`/events/${encodeURIComponent(row.event_id)}#corrections`}>{row.caseState ? 'Review · ' + row.caseState : row.canRequest ? 'Request correction' : 'View event'}</Link>
              <details><summary>Timeline</summary>
                {[...row.timeline].sort((a,b) => Date.parse(a.at)-Date.parse(b.at)).map((entry,index) =>
                  <p key={index}>{manilaTimestamp(entry.at)} · {entry.action} {entry.actor} {entry.note}</p>)}
              </details>
              {operations(row,data.access,actor).map(action => <button key={action} type="button" disabled={busy}
                className="btn btn-sm btn-ghost" onClick={() => {setNote('');setDialog({row,action})}}>{labels[action]}</button>)}
              {row.needsReview && row.exempt && row.paidCents>0 && !row.legacy && !row.source && <p>Review the original payment in Finance before reconciliation.</p>}
            </td>
          </tr>)}</tbody></table>
        </div>
        {limit<rows.length && <button type="button" className="btn" onClick={() => setLimit(n => n+50)}>Show more</button>}
      </>}
    </section>
    {dialog && <Modal titleId="sanction-title" dismiss={() => setDialog(undefined)}>
      <form className="modal-content case-list" onSubmit={e => {e.preventDefault();confirm()}}>
        {'preview' in dialog ? <>
          <h2 id="sanction-title">Review sanctions</h2>
          <p>{dialog.preview.name} · {dialog.preview.date}</p>
          <p>{dialog.preview.eligible} eligible · {dialog.preview.exempt} exempt · {dialog.preview.existing} already issued · {dialog.preview.deferred} awaiting attendance review</p>
          <strong>New penalties: {pesos.format(dialog.preview.amount)}</strong>
        </> : <>
          <h2 id="sanction-title">{labels[dialog.action]}</h2>
          <p>{dialog.row.name} ({dialog.row.student_id}) · {dialog.row.events?.event_name}</p>
          <p>{dialog.row.sanction_id} · {pesos.format(Number(dialog.row.amount))} · {statusLabel(dialog.row)}</p>
          {dialog.action === 'pay' && <strong>Record {money(balance(dialog.row).outstanding)} in cash and mark paid.</strong>}
          {['reverse','refund'].includes(dialog.action) && <p>Adjustment amount: {money(dialog.row.sourceAmount ?? dialog.row.paidCents)}. The payment remains recorded until Finance approves the adjustment. A reversal restores the unpaid balance.</p>}
          {dialog.action === 'waived' && <p>This removes the outstanding obligation and records the attendance reconciliation.</p>}
          {dialog.action === 'reconcile' && <p>Close the attendance review without changing the payment or balance.</p>}
          {dialog.action === 'refunded' && <p>Confirm only after the refund has been completed. This does not transfer money.</p>}
          <label>{dialog.action === 'pay' ? 'Payment reference (optional)' : 'Reason and reference'}
            <textarea value={note} onChange={e => setNote(e.target.value)} required={dialog.action!=='pay'} maxLength={500} />
          </label>
        </>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setDialog(undefined)}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || ('preview' in dialog ? !dialog.preview.eligible : dialog.action!=='pay' && note.trim().length<3)}>Confirm</button>
        </div>
      </form>
    </Modal>}
  </div>
}
