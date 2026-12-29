import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useReviews } from '../attendance-reviews/ReviewProvider'
import type { Action, Campaign, Summary } from './model'
import type { Command } from './commands'
import { prepare, outcome } from './commands'
import { load, save } from './operations'

type Pending = { command: Command; form?: HTMLFormElement }
type Recovery = 'unknown' | 'review' | 'saved'

export function useFinancialAssessments(org: number) {
  const reviews = useReviews()
  const [data, setData] = useState<Summary>()
  const [selected, select] = useState('')
  const [pending, setPending] = useState<Pending>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [recovery, setRecovery] = useState<Recovery>()
  const generation = useRef(0)
  const writing = useRef(false)
  const active = useRef(false)

  const read = useCallback(async () => {
    if (writing.current) { return }
    const request = ++generation.current
    try {
      const summary = await load(org)
      if (request !== generation.current) { return }
      setData(summary)
      setError('')
      setRecovery(state => state === 'unknown' ? 'review' : state === 'saved' ? undefined : state)
    } catch {
      if (request === generation.current) {
        setError('Unable to refresh charges. Check your connection and organization access, then refresh.')
      }
    } finally {
      if (request === generation.current) { setLoading(false) }
    }
  }, [org])

  const refresh = useCallback(() => {
    if (writing.current) { return }
    setPending(undefined)
    setLoading(true)
    return read()
  }, [read])

  useLayoutEffect(() => {
    active.current = true
    let revision = reviews.revision('clearance')
    const requests = generation
    const initial = requests.current
    queueMicrotask(() => {
      if (requests.current === initial) { void read() }
    })
    const unsubscribe = reviews.subscribe(() => {
      const next = reviews.revision('clearance')
      if (next !== revision) {
        revision = next
        void refresh()
      }
    })
    return () => {
      active.current = false
      requests.current++
      unsubscribe()
    }
  }, [reviews, read, refresh])

  const period = data?.periods.find(p => p.id === selected) ??
    data?.periods.find(p => p.starts <= data.today && p.ends >= data.today) ?? data?.periods[0]
  const mine = data?.mine.filter(c => c.period_id === period?.id) ?? []
  const campaigns = data?.campaigns.filter(c => c.period_id === period?.id) ?? []
  const events = data?.events.filter(e => period && e.date >= period.starts && e.date <= period.ends) ?? []
  const busy = loading || saving || !!recovery

  function submit(action: Action, campaign?: Campaign, form?: HTMLFormElement) {
    if (!period || !data || busy || pending) { return }
    setMessage('')
    setError('')
    try {
      const command = prepare(data, period, action, campaign, form && new FormData(form))
      setPending({ command, form })
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'Check your inputs.')
    }
  }

  async function confirm() {
    if (!pending || busy || writing.current) { return }
    const { command, form } = pending
    writing.current = true
    setSaving(true)
    setPending(undefined)
    let issued: number | string
    try {
      issued = await save(org, command)
    } catch {
      if (active.current) { setRecovery('unknown') }
      return
    } finally {
      writing.current = false
      if (active.current) { setSaving(false) }
    }
    if (!active.current) { return }
    if (typeof issued === 'string') {
      setError(issued)
      return
    }
    form?.reset()
    setMessage(outcome(command, issued))
    setRecovery('saved')
    if (command.action === 'open' || command.action === 'approve' || issued > 0) {
      reviews.financialChange('')
    } else {
      await refresh()
    }
  }

  function setSelected(id: string) {
    select(id)
    setMessage('')
    setError('')
  }

  return { data, period, mine, campaigns, events, setSelected, submit, pending, confirm,
    cancel: () => setPending(undefined), busy, loading, saving, refresh, recovery,
    acknowledge: () => { if (recovery === 'review') { setRecovery(undefined) } },
    message, error }
}
