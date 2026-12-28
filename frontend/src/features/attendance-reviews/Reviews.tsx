import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { manilaTimestamp } from '../../lib/attendanceDate'
import { useAttendanceReviews, useReviewInbox } from './useAttendanceReviews'
import { useReviews } from './ReviewProvider'
import { CaseAction } from './CaseAction'
import { downloadEvidence } from './evidence'
import { historyLabels, states } from './types'

export function ReviewInbox() {
  const {groups,failed,retry} = useReviewInbox()
  return <section className="task-paper case-list">
    <h2>Pending attendance review</h2>
    {failed ? <p role="alert">Could not load reviews. <button type="button" className="btn" onClick={retry}>Retry</button></p>
      : !groups ? <p role="status">Loading reviews…</p>
      : !groups.length ? <p>No pending attendance reviews.</p>
      : groups.map(g => <Link key={g.event} to={`/events/${encodeURIComponent(g.event)}#corrections`}>
        {g.name} · {g.total} pending {g.overdue > 0 && <strong> · {g.overdue} overdue</strong>}
        {g.finance > 0 && <span> · {g.finance} awaiting financial reconciliation</span>}
      </Link>)}
  </section>
}

export function AttendanceCases({ event, completed }: {event:string; completed:boolean}) {
  const {profile} = useAuth()
  const store = useReviews()
  const {data,failed,retry} = useAttendanceReviews(event)
  const [error,setError] = useState('')
  const list = Array.isArray(data) ? undefined : data
  async function download(id:string) {
    const signal = store.signal
    setError('')
    try {
      const file = await store.file(event,id)
      if (!signal.aborted) { downloadEvidence(id,file) }
    } catch {
      if (!signal.aborted) { setError('Could not download evidence. Check your access and try again.') }
    }
  }
  if (!failed && list && !completed && !list.items.length) { return null }
  return <section className="home-paper case-list" id="corrections">
    <h2>Attendance reviews</h2>
    {store.notices.has(event) && <p role="alert">{store.notices.get(event)}</p>}
    {failed && <p role="alert">Could not load reviews. <button type="button" className="btn" onClick={retry}>Retry</button></p>}
    {!failed && !list && <p role="status">Loading reviews…</p>}
    {error && <p role="alert">{error}</p>}
    {list && <>
      {completed && <p>Correction deadline: {list.deadline} · Philippine time</p>}
      {list.canRequest && !list.items.some(c => c.kind === 'correction' && c.student === profile?.student_id) &&
        <CaseAction action="correction" event={event} eventName={list.eventName} remaining={3} />}
      {completed && list.reviewer && !list.canRequest && <CaseAction action="reopen" event={event} eventName={list.eventName} />}
      {list.items.map(c => {
        const pending = c.state === 'submitted' || c.state === 'reviewing'
        const changed = c.kind === 'correction' && c.original !== c.current && pending
        const props = { id:c.id, event, eventName:list.eventName, item:c, version:c.version }
        return <article className="home-event" key={c.id}>
          <h3>{c.student} · {c.kind === 'correction' ? 'Correction' : 'Identity mismatch'}</h3>
          <strong>{states[c.state]}{c.appealed && ' · Appealed'}</strong>
          <p>Original: {c.original ?? 'No record'} · Current: {c.current ?? 'No record'} · Proposed: {c.proposed}</p>
          {changed && <p role="alert">Attendance changed since submission. Approval is blocked until the discrepancy is resolved.</p>}
          {pending && <p>{c.overdue ? 'Overdue' : 'Review due'} · {c.due}</p>}
          {c.timeline.map((item,index) => <p key={index}><small>{manilaTimestamp(item.at)} · {historyLabels[item.action]}</small><br />{item.note}</p>)}
          {c.financePending && <p>Financial reconciliation pending.</p>}
          <div className="header-actions">
            {c.files.map((file,i) => <button type="button" className="btn" key={file} onClick={() => void download(file)}>Download evidence {i+1}</button>)}
            {pending && list.investigator && c.student !== profile?.student_id && <CaseAction {...props} action="recommend" />}
            {pending && c.canDecide && <>{completed && !changed && <CaseAction {...props} action="approve" />}<CaseAction {...props} action="reject" /></>}
            {c.canAppeal && <CaseAction {...props} action="appeal" remaining={3-c.files.length} />}
            {c.canReconcile && <Link className="btn" to={`/sanctions?event=${encodeURIComponent(event)}&student=${encodeURIComponent(c.student)}`}>Review sanction</Link>}
          </div>
        </article>
      })}
    </>}
  </section>
}
