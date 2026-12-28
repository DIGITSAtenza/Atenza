import { invalidateStudentEvents } from '../../lib/studentEvents'
import { reviewClient } from './queries'
import { submitReview } from './actions'
import type { Target } from './actions'
import type { Draft, Group, List } from './types'

export function createReviewStore(org: number, actor: number, identity: string) {
  const call = reviewClient(org, actor)
  const notices = new Map<string,string>()
  const drafts = new Map<string,Draft>()
  const pending = new Set<string>()
  const reads = new Map<string,Promise<Group[] | List>>()
  const listeners = new Set<() => void>()
  const revisions = new Map<string,number>()
  let controller = new AbortController()
  let channel: BroadcastChannel | undefined
  function invalidate(event: string, attendance = false) {
    reads.delete('')
    reads.delete(event)
    const keys = new Set(['',event,'sanctions','clearance'])
    if (attendance) {
      invalidateStudentEvents()
      keys.add('summary:' + event)
    }
    for (const key of keys) { revisions.set(key, (revisions.get(key) ?? 0) + 1) }
    for (const notify of listeners) { notify() }
  }
  const sync = () => invalidate('')
  function start() {
    if (controller.signal.aborted) { controller = new AbortController() }
    if (!org || !actor || !identity) { return () => controller.abort() }
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('attendance-reviews-' + org)
      channel.onmessage = ({data}:MessageEvent<{event:string;attendance:boolean}>) => {
        if (typeof data?.event === 'string') { invalidate(data.event, data.attendance === true) }
      }
    }
    window.addEventListener('focus', sync)
    return () => {
      window.removeEventListener('focus',sync)
      channel?.close()
      channel = undefined
      controller.abort()
      reads.clear()
      notices.clear()
      drafts.clear()
      pending.clear()
    }
  }
  function financialChange(event: string) {
    invalidate(event)
    channel?.postMessage({ event })
  }
  function read(event: string) {
    const existing = reads.get(event)
    if (existing) { return existing }
    const promise = call<Group[] | List>(event,event ? 'list' : 'inbox',controller.signal)
      .finally(() => { if (reads.get(event) === promise) { reads.delete(event) } })
    reads.set(event,promise)
    return promise
  }
  async function save(key: string, target: Target, draft: Draft) {
    const lock = JSON.stringify([target.event,target.id ?? key])
    if (pending.has(lock)) { throw new Error('A submission is already in progress.') }
    pending.add(lock)
    const {signal} = controller
    try {
      await submitReview(call,target,draft,signal)
      signal.throwIfAborted()
      drafts.delete(key)
      notices.delete(target.event)
      const attendance = target.action === 'approve'
      invalidate(target.event,attendance)
      channel?.postMessage({event:target.event,attendance})
    } finally { pending.delete(lock) }
  }
  return {
    start, notices, drafts, save, read, invalidate, financialChange,
    get signal() { return controller.signal },
    file: (event:string,id:string) => call<{data:string;mime:string}>(event,'file',controller.signal,{id}),
    revision: (key:string) => revisions.get(key) ?? 0,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
