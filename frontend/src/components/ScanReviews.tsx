import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { manilaTimestamp } from '../lib/attendanceDate'

interface Review {
  client_scan_id: string
  student_id: string
  event_name: string
  event_id: string
  session_type: string
  scanned_by: number
  scan_time: string
  created_at: string
  status: string
  message: string | null
  review_note: string | null
  reviewed_by: number | null
  reviewed_at: string | null
}

export default function ScanReviews({ org, officer, revision }: { org: number; officer: number; revision: number }) {
  const [loaded, setLoaded] = useState<{
    key: string
    rows: Review[]
    admin: boolean
    count: number | null
    error: string
  } | null>(null)
  const [history, setHistory] = useState(false)
  const [page, setPage] = useState(0)
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const size = 20
  const loadKey = `${org}:${officer}:${page}:${history ? '1' : '0'}:${revision}:${reload}`

  useEffect(() => {
    let active = true
    async function load() {
      const role = await supabase.rpc('current_is_admin')
      if (role.error) { throw role.error }
      let query = supabase.from('attendance_sync_attempts')
        .select('client_scan_id,student_id,event_name,event_id,session_type,scanned_by,scan_time,created_at,status,message,review_note,reviewed_by,reviewed_at', { count: 'exact' })
        .eq('org_id', org).not('capture_uid', 'is', null)
      query = history ? query.neq('status', 'needs_review') : query.eq('status', 'needs_review')
      const res = await query
        .order('attempt_id', { ascending: history === false })
        .range(page * size, (page + 1) * size - 1)
        .returns<Review[]>()
      if (res.error) { throw res.error }
      if (!active) { return }
      if (page && !res.data.length) { setPage(page - 1); return }
      setLoaded({
        key: loadKey,
        admin: role.data === true,
        rows: res.data,
        count: res.count ?? res.data.length,
        error: '',
      })
    }
    void load().catch((error: unknown) => {
      if (active) {
        setLoaded({
          key: loadKey,
          admin: false,
          rows: [],
          count: null,
          error: `Review list unavailable: ${error instanceof Error ? error.message : String(error)}`,
        })
      }
    })
    return () => { active = false }
  }, [org, officer, page, history, revision, reload, loadKey])

  const isCurrent = loaded?.key === loadKey
  const rows = isCurrent ? loaded.rows : []
  const admin = isCurrent ? loaded.admin : false
  const count = isCurrent ? loaded.count : null
  const error = actionError || (isCurrent ? loaded.error : '')

  async function decide(row: Review, decision: 'approve' | 'dismiss', note: string) {
    setBusy(true)
    setNotice('')
    setActionError('')
    try {
      const { data, error: rpcError } = await supabase.rpc('record_scan', {
        p_student_id: row.student_id, p_event_id: row.event_id, p_session_type: row.session_type,
        p_client_scan_id: row.client_scan_id, p_org_id: org, p_decision: decision, p_note: note,
      })
      const result: unknown = data
      const clientScanId = result && typeof result === 'object' && 'client_scan_id' in result ? result.client_scan_id : null
      const status = result && typeof result === 'object' && 'status' in result && typeof result.status === 'string' ? result.status : ''
      if (rpcError || clientScanId !== row.client_scan_id) { throw Error(rpcError?.message ?? 'Refresh to check the decision.') }
      setNotice(`${row.student_id} • ${row.session_type}: ${status}`)
      setReload((v) => v + 1)
    } catch (error: unknown) { setActionError(String(error)) }
    finally { setBusy(false) }
  }

  return <section id="reviews" className="events-section" style={{ scrollMarginTop: 90 }}>
    <div className="section-header">
      <h2>{history ? 'Sync history' : 'Awaiting review'} ({count ?? '…'})</h2>
      <button type="button" className="btn btn-ghost" onClick={() => { setHistory(!history); setPage(0) }}>
        {history ? 'Pending reviews' : 'Sync history'}
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setReload(v => v + 1)}>Refresh</button>
    </div>
    {notice && <p role="status" className="flash-message flash-success">{notice}</p>}
    {error && <p role="alert" className="flash-message flash-danger">{error}</p>}
    {!history && <p>A different administrator must verify the officer and device time against independent evidence before approval.</p>}
    {rows.map(row => <article className="scan-card" key={row.client_scan_id}>
      <strong>{row.student_id} • {row.event_name} ({row.event_id}) • {row.session_type}</strong>
      <p>Officer #{row.scanned_by} · Captured {manilaTimestamp(row.scan_time)} · Uploaded {manilaTimestamp(row.created_at)}</p>
      <p>{row.status === 'synced'
        ? row.reviewed_by ? 'Approved and recorded' : 'Recorded automatically · No admin review'
        : [row.status, row.message].filter(Boolean).join(' · ')}</p>
      {row.reviewed_by && row.reviewed_at && <p>Reviewed by #{row.reviewed_by} · {manilaTimestamp(row.reviewed_at)} · {row.review_note}</p>}
      {admin && row.status === 'needs_review' && row.scanned_by !== officer && (
        <form onSubmit={e => {
          e.preventDefault()
          const button = (e.nativeEvent).submitter as HTMLButtonElement | null
          if (button?.value !== 'approve' && button?.value !== 'dismiss') { return }
          void decide(row, button.value, String(new FormData(e.currentTarget).get('note')).trim())
        }}>
          <label>Evidence checked or reason for dismissal
            <textarea name="note" className="form-control" required minLength={3} maxLength={500} />
          </label>
          <button type="submit" disabled={busy} className="btn btn-primary" value="approve">Approve attendance</button>
          <button type="submit" disabled={busy} className="btn btn-ghost" value="dismiss">Dismiss without recording</button>
        </form>
      )}
    </article>)}
    {page > 0 && <button type="button" className="btn btn-ghost" onClick={() => setPage(page - 1)}>Previous</button>}
    {(page + 1) * size < (count ?? 0) && <button type="button" className="btn btn-ghost" onClick={() => setPage(page + 1)}>Next</button>}
  </section>
}
