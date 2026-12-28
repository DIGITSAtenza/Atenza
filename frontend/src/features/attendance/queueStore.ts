import { listPendingScans } from '../../lib/offline'
import type { PendingScan } from '../../lib/offline'

interface Snapshot {
  rows: PendingScan[] | null
  replayable: number | null
  attention: number | null
  error: string | null
}

export function createQueueStore(officer: number | null, org: number | null, uid: string, read = listPendingScans) {
  let snapshot: Snapshot = { rows: null, replayable: null, attention: null, error: null }
  let request = 0
  const listeners = new Set<() => void>()
  function publish(next: Snapshot) {
    snapshot = next
    for (const listener of listeners) { listener() }
  }

  // Sign-out needs a fresh answer. Superseded requests return undefined, failed reads return null.
  async function refresh() {
    if (!officer || !org || !uid) { return }
    const id = ++request
    try {
      const rows = await read(officer, org, uid)
      if (id !== request) { return }
      const replayable = rows.filter(row => row.status === 'queued' || row.status === 'retryable').length
      publish({ rows, replayable, attention: rows.length - replayable, error: null })
      return rows
    } catch {
      if (id !== request) { return }
      publish({ ...snapshot, error: snapshot.rows ? 'Couldn’t refresh the queue. Showing the last known counts.' : 'Couldn’t read the offline queue.' })
      return null
    }
  }

  return {
    refresh,
    get: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    invalidate: () => { request++ },
  }
}
