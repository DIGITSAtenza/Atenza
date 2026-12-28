import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Modal from '../../components/Modal'
import { useAuth } from '../../context/AuthContext'
import { useReviews } from './ReviewProvider'
import { validateFiles } from './evidence'
import { ReviewError } from './errors'
import { actions } from './types'
import type { Draft, Review } from './types'
import type { Target } from './actions'

interface Props extends Target { item?: Review; eventName?: string }

function Preview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const node = image.current
    if (!node) { return }
    const url = URL.createObjectURL(file)
    node.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <span>
    {file.type.startsWith('image/') && <img ref={image} alt="" width={64} height={64} style={{objectFit:'contain'}} />}
    {file.name} ({Math.ceil(file.size / 1024)} KB)
  </span>
}

const consequences: Partial<Record<Target['action'],string>> = {
  approve: 'This replaces the overall attendance mark. Existing financial transactions stay unchanged.',
  reject: 'This rejects the request without changing attendance.',
  reopen: 'Students can submit corrections for this event for another seven days.',
  reconciled: 'This clears the pending flag. Confirm only after completing the financial review.',
}

export function CaseAction(props: Props) {
  const {profile,user} = useAuth()
  const {event,id,action,record} = props
  const key = JSON.stringify([user?.id,profile?.id,profile?.org_id,event,id,action,record])
  return <Form key={key + String(props.version)} draftKey={key} {...props} />
}

function Form({draftKey, item, eventName, ...target}: Props & {draftKey:string}) {
  const {event,action,remaining = 0} = target
  const store = useReviews()
  const [draft,setDraft] = useState<Draft>(() => store.drafts.get(draftKey) ?? {note:'',mark:'',files:[]})
  const [open,setOpen] = useState(false)
  const [confirm,setConfirm] = useState(false)
  const [busy,setBusy] = useState(false)
  const [sent,setSent] = useState(false)
  const [error,setError] = useState('')
  const [duplicate,setDuplicate] = useState(false)
  const lock = useRef(false)
  const title = actions[action]
  const consequence = consequences[action]
  function update(change: Partial<Draft>) {
    const next = {...draft,...change}
    store.drafts.set(draftKey,next)
    setDraft(next)
    setError('')
    setConfirm(false)
  }
  function dismiss() {
    if (lock.current) { return }
    setOpen(false)
    setConfirm(false)
  }
  function clear() {
    store.drafts.delete(draftKey)
    setDraft({note:'',mark:'',files:[]})
    setError('')
    setDuplicate(false)
    setConfirm(false)
    setOpen(false)
  }
  async function submit() {
    if (lock.current) { return }
    if (draft.note.trim().length < 3) { setError('Enter at least three characters for the reason.'); return }
    if (consequence && !confirm) { setConfirm(true); return }
    lock.current = true
    setBusy(true)
    setError('')
    const signal = store.signal
    try {
      await store.save(draftKey,target,draft)
      if (signal.aborted) { return }
      clear()
      setSent(true)
    } catch (error_) {
      if (signal.aborted) { return }
      setError(error_ instanceof Error ? error_.message : 'Check your connection and try again.')
      setConfirm(false)
      if (error_ instanceof ReviewError && error_.refresh) {
        store.notices.set(event,error_.message)
        setDuplicate(error_.duplicate)
        store.invalidate(event)
      }
    } finally {
      lock.current = false
      if (!signal.aborted) { setBusy(false) }
    }
  }
  if (sent && action === 'mismatch') { return <span role="status">Submitted for review</span> }
  return <>
    <button type="button" className="btn" onClick={() => setOpen(true)}>{title}</button>
    {open && <Modal titleId="case-action-title" dismiss={dismiss}>
      <form className="modal-content case-list" onSubmit={e => {e.preventDefault(); void submit()}}>
        <h2 id="case-action-title">{title}</h2>
        <p>{eventName || event}{item && ' · ' + item.student}</p>
        {confirm ? <>
          {item && <p>Current attendance: {item.current ?? 'No record'} · Proposed: {item.proposed}</p>}
          <p>{consequence}</p><p>Reason: {draft.note}</p>
        </> : <>
          {action === 'correction' && <label>Requested overall attendance
            <select required disabled={busy} value={draft.mark} onChange={e => update({mark:e.target.value})}>
              <option disabled value="">Choose classification</option>
              {['Present','Late','Incomplete','Absent'].map(mark => <option key={mark}>{mark}</option>)}
            </select></label>}
          {action === 'mismatch' && <p>This flags the recorded attendance for review.</p>}
          <label>{action === 'appeal' ? 'New information or clarification' : action === 'reconciled' ? 'Adjustment reference and outcome' : 'Reason'}
            <textarea value={draft.note} disabled={busy} minLength={3} maxLength={1500} required rows={4}
              onChange={e => update({note:e.target.value})} /></label>
          {remaining > 0 && <label>Private evidence · {remaining-draft.files.length} remaining · 5 MB each
            <input type="file" multiple accept="image/jpeg,image/png,application/pdf" disabled={busy || draft.files.length >= remaining}
              onChange={e => {
                const files = [...draft.files,...Array.from(e.target.files ?? [])]
                e.target.value = ''
                try { validateFiles(files,remaining); update({files}) }
                catch (error_) { setError(error_ instanceof Error ? error_.message : 'Check the selected files.') }
              }} /></label>}
          {draft.files.map((file,i) => <div key={i}>
            <Preview file={file} />
            <button type="button" className="btn" disabled={busy} onClick={() => update({files:draft.files.filter((_,n) => n !== i)})}>Remove</button>
          </div>)}
        </>}
        {error && <p role="alert">{error}</p>}
        {duplicate && <Link to={`/events/${encodeURIComponent(event)}#corrections`} onClick={dismiss}>View attendance reviews</Link>}
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => confirm ? setConfirm(false) : dismiss()}>{confirm ? 'Back' : 'Close'}</button>
          {!confirm && <button type="button" className="btn" disabled={busy} onClick={clear}>Discard draft</button>}
          <button type="submit" className="btn btn-primary" disabled={busy || duplicate}>{busy ? 'Saving…' : confirm ? 'Confirm' : consequence ? 'Review decision' : title}</button>
        </div>
      </form>
    </Modal>}
  </>
}
