import { useLayoutEffect, useRef, useState } from 'react'
import { useReviewRevision, useReviews } from '../attendance-reviews/ReviewProvider'
import { loadSanctions } from './queries'
import type { Scope } from './types'

export function useSanctions(scope: Scope) {
  const {org,actor,manage} = scope
  const reviews = useReviews()
  const revision = useReviewRevision('sanctions')
  const [snapshot,setSnapshot] = useState<{key:string; value?:Awaited<ReturnType<typeof loadSanctions>>; failure?:string}>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const lock = useRef(false)
  const [attempt,setAttempt] = useState(0)
  const key = JSON.stringify([org,actor,manage,revision,attempt])
  const current = snapshot?.key === key ? snapshot : undefined
  useLayoutEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    void loadSanctions({org,actor,manage},signal).then(result => {
      if (!signal.aborted) { setSnapshot({key,value:result}) }
    }).catch((error_:unknown) => {
      if (!signal.aborted) { setSnapshot({key,failure:error_ instanceof Error ? error_.message : 'Unable to load sanctions.'}) }
    })
    return () => controller.abort()
  }, [org,actor,manage,key])

  async function run(event:string, work:(signal:AbortSignal) => Promise<string>) {
    if (lock.current) { return }
    lock.current = true
    setBusy(true)
    setError('')
    setNotice('')
    const signal = reviews.signal
    try {
      const message = await work(signal)
      if (signal.aborted) { return }
      setNotice(message)
      if (message) { reviews.financialChange(event) }
    } catch (error_) {
      if (!signal.aborted) { setError(error_ instanceof Error ? error_.message : 'Refresh and check the records before retrying.') }
    } finally {
      lock.current = false
      if (!signal.aborted) { setBusy(false) }
    }
  }
  return {data:current?.value,error:error || current?.failure,busy,notice,run,refresh:() => {
    setError('')
    setAttempt(n => n+1)
  }}
}
