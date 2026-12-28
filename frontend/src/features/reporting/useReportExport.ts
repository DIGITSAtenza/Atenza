import { useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { canUseOfficerTools } from '../../lib/types'
import { downloadBlob } from '../../lib/reports'
import { queryReport } from './queries'
import { formatReport } from './formatting'
import { legacyFile, recordExport } from './history'
import { printable } from './print'
import { csvText } from './csv'
import type { Request } from './types'
import type { SavedReport } from './history'

type Job = Request | SavedReport

export function useReportExport(onSaved?: () => void) {
  const { profile, roles, user } = useAuth()
  const allowed = canUseOfficerTools(profile, roles)
  const actor = profile?.id
  const org = profile?.org_id
  const current = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState<Job | null>(null)
  const [saving, setSaving] = useState(false)
  useLayoutEffect(() => {
    setMessage('')
    setRetry(null)
    setProgress(null)
    setSaving(false)
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [actor, org, user?.id, allowed])

  async function run(job: Job) {
    if (!actor || !org || !allowed || current.current) { return }
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    setProgress(0)
    setRetry(null)
    setMessage('')
    let popup: Window | null = null
    const close = () => {
      popup?.close()
      popup = null
    }
    signal.addEventListener('abort', close)
    try {
      if ('id' in job) {
        const file = await legacyFile(org, job.id, signal)
        signal.throwIfAborted()
        downloadBlob(file, job.filename)
        return
      }
      if (job.format === 'pdf') {
        popup = window.open('', '_blank')
        if (!popup) { throw new Error('Allow pop-ups to open the printable report.') }
        popup.document.body.textContent = 'Preparing report…'
      }
      const scope = { actor, org }
      const data = await queryReport(scope, job, signal, setProgress)
      signal.throwIfAborted()
      if (!data.rows.length) {
        setMessage('No attendance records match this report.')
        return
      }
      const report = formatReport(job, data)
      let bytes = 0
      if (popup) {
        if (popup.closed) { return }
        popup.document.write(printable(report))
        popup.document.close()
        popup.print()
        popup = null
      } else {
        const file = new Blob([csvText(report)], { type: 'text/csv;charset=utf-8' })
        bytes = file.size
        downloadBlob(file, report.filename)
      }
      setSaving(true)
      try {
        await recordExport(scope, job, report, bytes, signal)
        if (!signal.aborted) { onSaved?.() }
      } catch {
        if (!signal.aborted) { setMessage('Report delivered, but export history could not be saved.') }
      }
    } catch (error) {
      if (!signal.aborted) {
        setMessage(error instanceof Error ? error.message : 'Unable to prepare report.')
        setRetry(job)
      }
    } finally {
      close()
      if (current.current === controller) {
        current.current = null
        setProgress(null)
        setSaving(false)
      }
    }
  }

  function cancel() {
    if (saving) { return }
    current.current?.abort()
    current.current = null
    setProgress(null)
    setMessage('Export cancelled.')
  }
  return { run, progress, busy: progress !== null, saving, cancel, message, retry }
}
