import { expect, it, vi } from 'vitest'
import type { PendingScan, ScanStatus } from '../../lib/offline'
import { createQueueStore } from './queueStore'
import { replaySummary, retrySummary } from './delivery'

function row(status: ScanStatus): PendingScan {
  return { id: status, status, org_id: 1, scanned_by: 2, auth_user_id: 'officer',
    student_id: '1234567', event_id: 'demo', session_type: 'am_in',
    scan_time: '2026-12-11T23:59:00Z', queued_at: '2026-12-11T23:59:00Z', attempts: 0 }
}

it('keeps the last successful counts while a fresh sign-out check fails and can recover', async () => {
  const rows = [row('queued'), row('retryable'), row('rejected'), row('needs_review')]
  const read = vi.fn().mockResolvedValueOnce(rows).mockRejectedValueOnce(Error('storage')).mockResolvedValue([])
  const store = createQueueStore(2, 1, 'officer', read)
  expect(store.get().replayable).toBeNull()
  expect(await store.refresh()).toEqual(rows)
  expect(read).toHaveBeenCalledWith(2, 1, 'officer')
  expect(await store.refresh()).toBeNull()
  expect(store.get()).toMatchObject({ rows, replayable: 2, attention: 2 })
  expect(store.get().error).toBeTruthy()
  expect(await store.refresh()).toEqual([])
  expect(store.get()).toEqual({ rows: [], replayable: 0, attention: 0, error: null })
})

it('discards late reads after a newer refresh or an owner change', async () => {
  let finish!: (rows: PendingScan[]) => void
  const read = vi.fn(() => new Promise<PendingScan[]>(resolve => { finish = resolve }))
  const store = createQueueStore(2, 1, 'officer', read)
  const first = store.refresh()
  read.mockResolvedValueOnce([row('queued')])
  await store.refresh()
  finish([])
  expect(await first).toBeUndefined()
  expect(store.get().replayable).toBe(1)
  const late = store.refresh()
  store.invalidate()
  const next = createQueueStore(3, 4, 'other', read)
  finish([])
  expect(await late).toBeUndefined()
  expect(next.get().rows).toBeNull()
  await createQueueStore(null, null, '', read).refresh()
  expect(read).toHaveBeenCalledTimes(3)
})

it('distinguishes explicit retries and server reviews in summaries', () => {
  expect(retrySummary('123', { status: 'synced' }).kind).toBe('ok')
  expect(retrySummary('123', { status: 'rejected', reason: 'Closed' }).text).toContain('Closed')
  expect(replaySummary({ synced: 2, duplicate: 1, retryable: 3, rejected: 4, needs_review: 5, dismissed: 6 }))
    .toBe('Synced 2, duplicates 1, retry 3, rejected 4, sent for review 5, dismissed 6.')
})

it('keeps a pending scan with its original organization across workspace switches', async () => {
  const pending = row('queued')
  const read = vi.fn(async (officer: number | null, org: number | null, uid: string | null) =>
    officer === pending.scanned_by && org === pending.org_id && uid === pending.auth_user_id ? [pending] : [])
  const original = createQueueStore(2, 1, 'officer', read)
  await original.refresh()
  original.invalidate()
  const next = createQueueStore(2, 2, 'officer', read)
  expect(await next.refresh()).toEqual([])
  expect(await createQueueStore(2, 1, 'officer', read).refresh()).toEqual([pending])
})
