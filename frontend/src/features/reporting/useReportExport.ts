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

interface ExportUiState {
  scopeKey: string
  progress: number | null
  message: string
  retry: Job | null
  saving: boolean
}

function emptyUi(scopeKey: string): ExportUiState {
  return { scopeKey, progress: null, message: '', retry: null, saving: false }
}

export function useReportExport(onSaved?: () => void) {
  const { profile, roles, user } = useAuth()
  const allowed = canUseOfficerTools(profile, roles)
  const actor = profile?.id
  const org = profile?.org_id
  const scopeKey = `${actor ?? ''}:${org ?? ''}:${user?.id ?? ''}:${allowed ? '1' : '0'}`
  const current = useRef<AbortController | null>(null)
  const [uiState, setUiState] = useState<ExportUiState>(() => emptyUi(scopeKey))

  useLayoutEffect(() => () => {
    current.current?.abort()
    current.current = null
  }, [scopeKey])

  const ui = uiState.scopeKey === scopeKey ? uiState : emptyUi(scopeKey)
  const patchUi = (runScope: string, patch: Partial<Omit<ExportUiState, 'scopeKey'>>) => {
    setUiState((prev) => {
      const base = prev.scopeKey === runScope ? prev : emptyUi(runScope)
      return { ...base, ...patch }
    })
  }

  async function run(job: Job) {
    if (!actor || !org || !allowed || current.current) { return }
    const runScope = scopeKey
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    patchUi(runScope, { progress: 0, retry: null, message: '' })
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
      const data = await queryReport(scope, job, signal, (value) => patchUi(runScope, { progress: value }))
      signal.throwIfAborted()
      if (!data.rows.length) {
        patchUi(runScope, { message: 'No attendance records match this report.' })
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
      patchUi(runScope, { saving: true })
      try {
        await recordExport(scope, job, report, bytes, signal)
        if (!signal.aborted) { onSaved?.() }
      } catch {
        if (!signal.aborted) { patchUi(runScope, { message: 'Report delivered, but export history could not be saved.' }) }
      }
    } catch (error) {
      if (!signal.aborted) {
        patchUi(runScope, {
          message: error instanceof Error ? error.message : 'Unable to prepare report.',
          retry: job,
        })
      }
    } finally {
      close()
      if (current.current === controller) {
        current.current = null
        patchUi(runScope, { progress: null, saving: false })
      }
    }
  }

  function cancel() {
    if (ui.saving) { return }
    current.current?.abort()
    current.current = null
    patchUi(scopeKey, { progress: null, message: 'Export cancelled.' })
  }

  return {
    run,
    progress: ui.progress,
    busy: ui.progress !== null,
    saving: ui.saving,
    cancel,
    message: ui.message,
    retry: ui.retry,
  }
}
