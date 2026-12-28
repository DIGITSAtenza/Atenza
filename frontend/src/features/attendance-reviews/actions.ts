import { encodeFiles } from './evidence'
import { ReviewError } from './errors'
import type { Action, Draft } from './types'
import type { reviewClient } from './queries'

export interface Target {
  action: Action
  event: string
  id?: string
  version?: number
  record?: number
  remaining?: number
}

export async function submitReview(call: ReturnType<typeof reviewClient>, target: Target, draft: Draft, signal: AbortSignal) {
  const { event, action, id, version, record, remaining = 0 } = target
  const note = draft.note.trim()
  if (note.length < 3 || note.length > 1500) { throw new Error('Enter a reason between 3 and 1,500 characters.') }
  const interrupted = 'Could not verify submission. Reconnect and retry to check its status first.'
  async function saved() {
    try {
      const status = await call<{saved:boolean}>(event,'status',signal,{ request: draft.request })
      return status.saved
    } catch { throw new Error(interrupted) }
  }
  if (draft.request && await saved()) { return }
  const files = await encodeFiles(draft.files, remaining, signal)
  signal.throwIfAborted()
  draft.request ??= crypto.randomUUID()
  try {
    await call(event,action,signal,{ id, version, record, files, mark: draft.mark, note, request: draft.request })
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof ReviewError) {
      draft.request = undefined
      throw error
    }
    if (!await saved()) { throw new Error(interrupted, {cause:error}) }
  }
}
