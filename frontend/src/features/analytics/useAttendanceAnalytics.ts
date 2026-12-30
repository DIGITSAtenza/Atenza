import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import type { AnalyticsResult } from './model'
import { loadAttendanceAnalytics } from './operations'

export interface UseAttendanceAnalyticsParams {
  orgId: number
  actorId: number
  canReport: boolean
  representative: boolean
}

interface ScopedRecord {
  scopeKey: string
  attempt: number
  result: AnalyticsResult
}

export function useAttendanceAnalytics(
  { orgId, actorId, canReport, representative }: UseAttendanceAnalyticsParams,
  loader: (org: number, report: boolean, client?: SupabaseClient) => Promise<AnalyticsResult> = loadAttendanceAnalytics,
  client: SupabaseClient = supabase,
) {
  const scopeKey = `${actorId}:${orgId}:${canReport ? '1' : '0'}:${representative ? '1' : '0'}`
  const [attempt, setAttempt] = useState(0)
  const [record, setRecord] = useState<ScopedRecord | null>(null)
  const requestSeq = useRef(0)

  useEffect(() => {
    if (representative) {
      return undefined
    }
    const seq = ++requestSeq.current
    let active = true

    void loader(orgId, canReport, client).then((result) => {
      if (!active || requestSeq.current !== seq) { return }
      setRecord({ scopeKey, attempt, result })
    })

    return () => { active = false }
  }, [orgId, canReport, representative, scopeKey, attempt, loader, client])

  const refresh = useCallback(() => {
    if (representative) { return }
    setAttempt((n) => n + 1)
  }, [representative])

  if (representative) {
    return {
      loading: false,
      result: {
        ok: false as const,
        kind: 'representative' as const,
        message: 'Representatives only have scanner access.',
      },
      refresh,
    }
  }

  const isCurrent = record !== null && record.scopeKey === scopeKey && record.attempt === attempt

  return {
    loading: !isCurrent,
    result: isCurrent ? record.result : null,
    refresh,
  }
}
