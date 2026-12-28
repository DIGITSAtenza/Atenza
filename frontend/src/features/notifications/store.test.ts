import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Notification } from '../../lib/types'
import type { NotificationSource } from './data'
import { createNotificationStore } from './store'

function notification(id: number, type = 'event'): Notification {
  return { id, user_id: 42, type, title: 'Update', message: null, link: null, created_at: null, is_read: 0 }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

function setup() {
  const source = {
    count: vi.fn<NotificationSource['count']>().mockResolvedValue(37),
    list: vi.fn<NotificationSource['list']>().mockResolvedValue([notification(1)]),
    markRead: vi.fn<NotificationSource['markRead']>().mockResolvedValue(1),
  }
  const store = createNotificationStore(source)
  return { source, store, snapshot: store.getSnapshot }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  vi.stubGlobal('navigator', { onLine: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('shares the exact total across consumers and commits all views only once a write succeeds', async () => {
  const { source, store, snapshot } = setup()
  const write = deferred<number>()
  source.markRead.mockReturnValueOnce(write.promise)
  store.observe('all')
  store.observe('all')
  store.observe('unread')
  store.observe('reminders')
  store.start()
  await settle()
  expect(source.list).toHaveBeenCalledTimes(3)
  expect(snapshot().unread).toBe(37)
  const saving = store.markRead('all')
  await store.markRead('all')
  expect(source.markRead).toHaveBeenCalledTimes(1)
  expect(snapshot().lists.unread.items).toHaveLength(1)
  expect(snapshot().unread).toBe(37)
  source.count.mockResolvedValue(0)
  source.list.mockRejectedValue(new Error('Refresh failed'))
  write.resolve(37)
  await saving
  expect(snapshot().lists.all.items?.[0].is_read).toBe(1)
  expect(snapshot().lists.unread.items).toEqual([])
  expect(snapshot().lists.reminders.items).toEqual([])
  expect(snapshot().unread).toBe(0)
})

it('applies only the displayed reminders and refills from the next unread events', async () => {
  const { store, source, snapshot } = setup()
  const shown = [1, 2, 3, 4, 5].map(id => notification(id))
  const other = notification(6, 'announcement')
  source.list.mockImplementation(async view => view === 'reminders' ? shown : [other, ...shown])
  const leave = store.observe('unread')
  store.observe('reminders')
  store.start()
  await settle()
  leave()
  const refill = deferred<Notification[]>()
  source.list.mockReturnValueOnce(refill.promise)
  source.markRead.mockResolvedValue(5)
  source.count.mockResolvedValue(32)
  await store.markRead([])
  expect(source.markRead).not.toHaveBeenCalled()
  await store.markRead([1, 2, 3, 4, 5])
  expect(source.markRead).toHaveBeenCalledWith([1, 2, 3, 4, 5])
  expect(snapshot().lists.unread.items).toEqual([other])
  expect(snapshot().lists.reminders.items).toBeNull()
  expect(snapshot().unread).toBe(32)
  refill.resolve([notification(7)])
  await settle()
  expect(snapshot().lists.reminders.items).toEqual([notification(7)])
})

it('does not double-count reminders if a poll sees the write before confirmation arrives', async () => {
  const { store, source, snapshot } = setup()
  const write = deferred<number>()
  source.markRead.mockReturnValueOnce(write.promise)
  store.start()
  await settle()
  const saving = store.markRead([1, 2])
  source.count.mockResolvedValueOnce(35).mockRejectedValueOnce(new Error('Refresh failed'))
  store.refresh()
  await settle()
  expect(snapshot().unread).toBe(35)
  write.resolve(2)
  await saving
  await settle()
  expect(snapshot()).toMatchObject({ unread: 35, countFailed: true })
})

it('retains data on failed refresh or write and supports retry without assuming a zero count', async () => {
  const { store, source, snapshot } = setup()
  const error = new Error('Unavailable')
  source.count.mockRejectedValueOnce(error)
  store.observe('all')
  store.start()
  await settle()
  expect(snapshot()).toMatchObject({ unread: null, countFailed: true })
  store.refresh()
  await settle()
  expect(snapshot()).toMatchObject({ unread: 37, countFailed: false })
  source.list.mockRejectedValueOnce(error)
  source.count.mockRejectedValueOnce(error)
  store.refresh()
  await settle()
  source.markRead.mockRejectedValueOnce(error)
  await store.markRead('all')
  expect(snapshot()).toMatchObject({ unread: 37, countFailed: true, saving: false, readError: 'all' })
  expect(snapshot().lists.all).toEqual({ items: [notification(1)], failed: true })
  source.count.mockResolvedValue(0)
  source.list.mockResolvedValue([])
  await store.markRead('all')
  await settle()
  expect(snapshot()).toMatchObject({ unread: 0, countFailed: false, readError: null })
  expect(snapshot().lists.all.failed).toBe(false)
})

it('refreshes during an outstanding poll and ignores its stale count and rows after a read', async () => {
  const { store, source, snapshot } = setup()
  const count = deferred<number>()
  const list = deferred<Notification[]>()
  store.observe('unread')
  store.start()
  await settle()
  source.count.mockReturnValueOnce(count.promise).mockResolvedValue(0)
  source.list.mockReturnValueOnce(list.promise).mockResolvedValue([])
  await vi.advanceTimersByTimeAsync(65_000)
  await store.markRead('all')
  expect(source.count).toHaveBeenCalledTimes(3)
  count.resolve(37)
  list.resolve([notification(1)])
  await settle()
  expect(snapshot().unread).toBe(0)
  expect(snapshot().lists.unread.items).toEqual([])
  expect(vi.getTimerCount()).toBe(1)
})

it('discards outstanding reads, writes and timers when the account or organization changes', async () => {
  const { store, source } = setup()
  const pending = deferred<number>()
  const rows = deferred<Notification[]>()
  source.count.mockReturnValue(pending.promise)
  source.list.mockReturnValue(rows.promise)
  source.markRead.mockReturnValue(pending.promise)
  store.observe('all')
  const stop = store.start()
  const saving = store.markRead('all')
  const changed = vi.fn()
  store.subscribe(changed)
  stop?.()
  const next = setup()
  expect(next.snapshot().unread).toBeNull()
  expect(next.snapshot().lists.all.items).toBeNull()
  next.source.count.mockResolvedValue(8)
  next.store.start()
  pending.resolve(37)
  rows.resolve([notification(1)])
  await saving
  await settle()
  expect(changed).not.toHaveBeenCalled()
  expect(source.count).toHaveBeenCalledTimes(1)
  expect(next.snapshot().unread).toBe(8)
  expect(vi.getTimerCount()).toBe(1)
})

it('polls only while online and visible, resumes promptly and removes listeners on teardown', async () => {
  const { source, store } = setup()
  const stop = store.start()
  await vi.advanceTimersByTimeAsync(59_999)
  expect(source.count).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(5001)
  expect(source.count).toHaveBeenCalledTimes(2)
  Object.assign(document, { hidden: true })
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(130_000)
  expect(source.count).toHaveBeenCalledTimes(2)
  Object.assign(document, { hidden: false })
  document.dispatchEvent(new Event('visibilitychange'))
  await settle()
  expect(source.count).toHaveBeenCalledTimes(3)
  Object.assign(navigator, { onLine: false })
  window.dispatchEvent(new Event('offline'))
  await vi.advanceTimersByTimeAsync(130_000)
  expect(source.count).toHaveBeenCalledTimes(3)
  Object.assign(navigator, { onLine: true })
  window.dispatchEvent(new Event('online'))
  await settle()
  expect(source.count).toHaveBeenCalledTimes(4)
  stop?.()
  window.dispatchEvent(new Event('online'))
  expect(vi.getTimerCount()).toBe(0)
  expect(source.count).toHaveBeenCalledTimes(4)
})
