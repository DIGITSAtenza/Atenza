import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { manilaTimestamp } from '../../lib/attendanceDate'
import { supabase } from '../../lib/supabase'
import { SESSION_LABELS } from '../../lib/types'
import type { AttendanceRecord, UserProfile } from '../../lib/types'

type Scan = Pick<AttendanceRecord, 'id' | 'event_id' | 'session_type' | 'scan_time' | 'status'>

export function Attendance({ profile, total, expanded = false }: { profile: UserProfile; total: number | null; expanded?: boolean }) {
  const [open, setOpen] = useState(expanded)
  const [attempt, setAttempt] = useState(0)
  const [openRevision, setOpenRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; records: Scan[] | null; counts: Record<string, number> }>()
  const { org_id: orgId, student_id: studentId } = profile
  const requestKey = `${orgId}:${studentId}:${attempt}:${openRevision}`
  const records = open && result?.key === requestKey ? result.records : undefined
  const counts = result?.key === requestKey ? result.counts : {}

  useEffect(() => {
    if (!open) { return }
    let active = true
    void Promise.all([
      supabase.from('attendance_summary').select('overall_status').eq('org_id', orgId).eq('student_id', studentId),
      supabase.from('attendance').select('id,event_id,session_type,scan_time,status').eq('org_id', orgId)
        .eq('student_id', studentId).order('scan_time', { ascending: false }).limit(10),
    ]).then(([summary, scans]) => {
      if (!active) { return }
      if (summary.error || scans.error) { setResult({ key: requestKey, records: null, counts: {} }); return }
      const statuses: Record<string, number> = {}
      for (const row of summary.data ?? []) {
        const status = String(row.overall_status).toLowerCase()
        statuses[status] = (statuses[status] ?? 0) + 1
      }
      setResult({ key: requestKey, records: scans.data ?? [], counts: statuses })
    }).catch(() => {
      if (active) { setResult({ key: requestKey, records: null, counts: {} }) }
    })
    return () => { active = false }
  }, [open, attempt, orgId, studentId, requestKey])

  return <details open={open} className="home-paper" onToggle={(event) => {
    const next = event.currentTarget.open
    setOpen(next)
    if (next) { setOpenRevision((revision) => revision + 1) }
  }}>
    <summary><History /> My attendance</summary>
    {records === undefined ? <p role="status">Loading attendance…</p> : records === null ?
      <p role="alert">Couldn’t load your attendance. <button type="button" className="btn" onClick={() => setAttempt((value) => value + 1)}>Retry</button></p> : <>
        <p>Total events: {total ?? '—'}</p>
        <div className="home-row">{['Present', 'Late', 'Incomplete', 'Absent'].map((label) =>
          <span key={label}>{label}: <b>{counts[label.toLowerCase()] ?? 0}</b></span>)}</div>
        <h2>Recent scans</h2>
        {!records.length && <p>Your scans will appear here after your first event.</p>}
        {records.map((record) => <div className="home-event" key={record.id}>
          <strong>{record.event_id} · {SESSION_LABELS[record.session_type] ?? record.session_type}</strong>
          <p>{manilaTimestamp(record.scan_time)} · {record.status}</p>
        </div>)}
      </>}
  </details>
}
