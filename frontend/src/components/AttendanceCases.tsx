import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { manilaTimestamp } from '../lib/attendanceDate'
import { useAuth } from '../context/AuthContext'
import Modal from './Modal'

type Case = {
  id: string; student: string; kind: string; state: string; due: string; overdue: boolean
  original: string | null; proposed: string; financePending: boolean; canReconcile: boolean
  canDecide: boolean; canAppeal: boolean; files: string[]
  timeline: { at: string; action: string; note: string }[]
}
type List = { reviewer: boolean; investigator: boolean; canRequest: boolean; deadline: string; items: Case[] }
type Group = { event: string; name: string; total: number; overdue: number }
const actions = {
  correction: 'Request correction', mismatch: 'Report identity mismatch', appeal: 'Submit appeal',
  approve: 'Approve change', reject: 'Reject change', recommend: 'Add private recommendation',
  reopen: 'Reopen requests for seven days', reconciled: 'Record completed reconciliation',
}
type Action = keyof typeof actions

function rpc<T>(org: number, event: string, action: string, data: object = {}) {
  return supabase.rpc('attendance_cases', { p_org: org, p_event: event, p_action: action, p_data: data }).returns<T>()
}

export function ReviewInbox() {
  const { profile } = useAuth()
  const [groups, setGroups] = useState<Group[]>([])
  useEffect(() => {
    setGroups([])
    if (!profile) { return }
    let current = true
    void rpc<Group[]>(profile.org_id, '', 'inbox').then(({ data }) => {
      if (current && Array.isArray(data)) { setGroups(data) }
    })
    return () => { current = false }
  }, [profile])
  if (!groups.length) { return null }
  return <section className="task-paper case-list"><h2>Pending attendance review</h2>
    {groups.map(g => <Link key={g.event} to={`/events/${encodeURIComponent(g.event)}#corrections`}>
      {g.name} · {g.total} pending {g.overdue > 0 && <strong> · {g.overdue} overdue</strong>}
    </Link>)}
  </section>
}

async function encodeFile(file: File) {
  if (file.size > 5 * 1024 * 1024 || !['image/jpeg','image/png','application/pdf'].includes(file.type)) {
    throw Error('Choose a PNG, JPG or PDF up to 5 MB.')
  }
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(Error('Couldn’t read the attachment. Select it again.'))
    reader.readAsDataURL(file)
  })
  return { mime: file.type, data }
}

export function CaseAction({ action, event, id, record, remaining = 0, done }: {
  action: Action; event: string; id?: string; record?: number; remaining?: number; done?: () => void
}) {
  const { profile } = useAuth()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const title = actions[action]
  async function submit(form: HTMLFormElement) {
    if (!profile || busy) { return }
    setBusy(true)
    setError('')
    try {
      const values = new FormData(form)
      const uploads = values.getAll('file').filter((f): f is File => typeof f !== 'string' && !!f.name)
      if (uploads.length > remaining) { throw Error(`You can add ${remaining} more files.`) }
      const files = await Promise.all(uploads.map(encodeFile))
      const result = await rpc(profile.org_id, event, action, { id, record, files, mark: values.get('mark'), note: values.get('note') })
      if (result.error) {
        setError(result.error.code === '23505' ? 'There is already a case for this student and event.' : 'Couldn’t save this request. Check your connection, permissions and deadline before retrying.')
        return
      }
      setSent(true)
      setOpen(false)
      done?.()
    } catch (e) { setError(e instanceof Error ? e.message : 'Check the attachments and retry.') }
    finally { setBusy(false) }
  }
  if (sent && !done) { return <span role="status">Submitted for review</span> }
  return <>
    <button type="button" className="btn" onClick={() => { setError(''); setOpen(true) }}>{title}</button>
    {open && <Modal titleId="case-action-title" dismiss={() => { if (!busy) { setOpen(false) } }}>
      <form className="modal-content case-list" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget) }}>
        <h2 id="case-action-title">{title}</h2>
        {action === 'correction' && <label>Requested overall attendance
          <select required name="mark" defaultValue=""><option disabled value="">Choose classification</option>
            {['Present','Late','Incomplete','Absent'].map(mark => <option key={mark}>{mark}</option>)}
          </select></label>}
        {action === 'mismatch' && <p>This flags the recorded attendance for review. An administrator must decide the outcome.</p>}
        <label>{action === 'appeal' ? 'New information or clarification' : action === 'reconciled' ? 'Adjustment reference and outcome' : 'Reason'}
          <textarea name="note" minLength={3} maxLength={1500} required rows={4} /></label>
        {remaining > 0 && <label>Private evidence · up to {remaining} files, 5 MB each
          <input name="file" type="file" multiple accept="image/jpeg,image/png,application/pdf" /></label>}
        {error && <p role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="btn" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : title}</button></div>
      </form>
    </Modal>}
  </>
}

export function AttendanceCases({ event, completed, refresh }: { event: string; completed: boolean; refresh: () => void }) {
  const { profile } = useAuth()
  const [list, setList] = useState<List>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!profile) { return }
    let active = true
    void rpc<List>(profile.org_id, event, 'list').then(({ data, error }) => {
      if (!active) { return }
      if (error) { setError('Couldn’t load attendance reviews.') }
      else if (data && 'items' in data) { setList(data) }
    })
    return () => { active = false }
  }, [event, profile])
  async function download(id: string) {
    if (!profile) { return }
    const { data } = await rpc<{data:string;mime:string}>(profile.org_id,event,'file',{ id })
    if (!data || !('mime' in data)) { setError('Couldn’t download evidence.'); return }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(data.data), ch => ch.charCodeAt(0))], { type: data.mime }))
    a.download = `evidence-${id}.${data.mime.split('/')[1]}`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  if (!error && (!list || (!completed && !list.items.length))) { return null }
  return <section className="home-paper case-list" id="corrections">
    <h2>Attendance reviews</h2>
    {error && <p role="alert">{error} <button type="button" className="btn" onClick={refresh}>Retry</button></p>}
    {list && <>
      {completed && <p>Correction deadline: {list.deadline} · Philippine time</p>}
      {list.canRequest && !list.items.some(c => c.kind === 'correction' && c.student === profile?.student_id) &&
        <CaseAction action="correction" event={event} remaining={3} done={refresh} />}
      {completed && list.reviewer && !list.canRequest && <CaseAction action="reopen" event={event} done={refresh} />}
      {list.items.map(c => {
        const pending = ['submitted', 'reviewing'].includes(c.state)
        const props = { id: c.id, event, done: refresh }
        return <article className="home-event" key={c.id}>
          <h3>{c.student} · {c.kind === 'correction' ? 'Correction' : 'Identity mismatch'}</h3>
          <p>{c.original || 'No record'} → {c.proposed} · <strong>{c.state}</strong></p>
          {pending && <p>{c.overdue ? 'Overdue' : 'Review due'} · {c.due}</p>}
          {c.timeline.map((item,index) => <p key={index}><small>{manilaTimestamp(item.at)} · {item.action}</small><br />{item.note}</p>)}
          {c.financePending && <p>Financial reconciliation pending.</p>}
          <div className="header-actions">
            {c.files.map((file,i) => <button type="button" className="btn" key={file} onClick={() => { void download(file) }}>Download evidence {i+1}</button>)}
            {pending && list.investigator && c.student !== profile?.student_id && <CaseAction {...props} action="recommend" />}
            {pending && c.canDecide && <>{completed && <CaseAction {...props} action="approve" />}<CaseAction {...props} action="reject" /></>}
            {c.canAppeal && <CaseAction {...props} action="appeal" remaining={3-c.files.length} />}
            {c.canReconcile && <CaseAction {...props} action="reconciled" />}
          </div>
        </article>
      })}
    </>}
  </section>
}
