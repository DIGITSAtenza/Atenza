import type { Notification } from '../../lib/types'
import type { NotificationSource, NotificationView, ReadTarget } from './data'

interface ListState {
  items: Notification[] | null
  failed: boolean
}

interface Snapshot {
  unread: number | null
  countFailed: boolean
  lists: Record<NotificationView, ListState>
  saving: boolean
  readError: 'all' | 'reminders' | null
}

const empty: ListState = { items: null, failed: false }

export function createNotificationStore(source: NotificationSource | null) {
  let state: Snapshot = {
    unread: null, countFailed: false, saving: false, readError: null,
    lists: { all: empty, unread: empty, reminders: empty },
  }
  const listeners = new Set<() => void>()
  const views = new Map<NotificationView, number>()
  const listRequests = new Map<NotificationView, symbol>()
  let countRequest = 0
  let lifetime = 0
  let active = false
  let timer: number | undefined

  function publish(patch: Partial<Snapshot>) {
    state = { ...state, ...patch }
    for (const listener of listeners) { listener() }
  }

  function setList(view: NotificationView, list: ListState) {
    publish({ lists: { ...state.lists, [view]: list } })
  }

  async function loadList(view: NotificationView) {
    if (!source || !active || document.hidden) { return }
    const request = Symbol(view)
    listRequests.set(view, request)
    if (!navigator.onLine) {
      setList(view, { ...state.lists[view], failed: true })
      return
    }
    try {
      const items = await source.list(view)
      if (listRequests.get(view) === request) { setList(view, { items, failed: false }) }
    } catch {
      if (listRequests.get(view) === request) { setList(view, { ...state.lists[view], failed: true }) }
    }
  }

  async function loadCount() {
    if (!source || !active || document.hidden || !navigator.onLine) { return }
    window.clearTimeout(timer)
    const request = ++countRequest
    try {
      const unread = await source.count()
      if (request === countRequest) { publish({ unread, countFailed: false }) }
    } catch {
      if (request === countRequest) { publish({ countFailed: true }) }
    } finally {
      if (request === countRequest && !document.hidden && navigator.onLine) {
        timer = window.setTimeout(refresh, 60_000 + Math.random() * 5000)
      }
    }
  }

  function refresh() {
    window.clearTimeout(timer)
    void loadCount()
    for (const view of views.keys()) { void loadList(view) }
  }

  function start() {
    if (!source) { return }
    active = true
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', refresh)
    refresh()
    return () => {
      active = false
      lifetime++
      countRequest++
      listRequests.clear()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', refresh)
    }
  }

  function observe(view: NotificationView) {
    const subscribers = views.get(view) ?? 0
    views.set(view, subscribers + 1)
    if (!subscribers) {
      void loadList(view)
      if (state.unread !== null || state.countFailed) { void loadCount() }
    }
    return () => {
      const remaining = (views.get(view) ?? 1) - 1
      if (remaining) { views.set(view, remaining) }
      else { views.delete(view) }
    }
  }

  async function markRead(target: ReadTarget) {
    if (!source || !active || state.saving || (target !== 'all' && !target.length)) { return }
    const started = lifetime
    // A concurrent count can already reflect the write before its response arrives.
    const previousCount = state.unread
    publish({ saving: true, readError: null })
    let changed: number | null
    try {
      changed = await source.markRead(target)
    } catch {
      if (started === lifetime) {
        publish({ saving: false, readError: target === 'all' ? 'all' : 'reminders' })
      }
      return
    }
    if (started !== lifetime) { return }

    // A poll or list started before this write may still return unread rows.
    countRequest++
    listRequests.clear()
    const { all, unread, reminders } = state.lists
    const nextCount = previousCount === null || changed === null
      ? state.unread : Math.max(0, previousCount - changed)
    const selected = (item: Notification) => target === 'all' || target.includes(item.id)
    const remaining = (list: ListState) => target === 'all'
      ? { items: [], failed: false }
      : { ...list, items: list.items?.filter(item => !selected(item)) ?? null }
    const pendingReminders = remaining(reminders)
    publish({
      saving: false,
      unread: target === 'all' ? 0 : nextCount,
      countFailed: target !== 'all' && state.countFailed,
      lists: {
        all: { ...all, items: all.items?.map(item => selected(item) ? { ...item, is_read: 1 } : item) ?? null },
        unread: remaining(unread),
        // Wait for the next five before showing Home's empty state.
        reminders: target !== 'all' && !pendingReminders.items?.length ? empty : pendingReminders,
      },
    })
    refresh()
  }

  return {
    start, observe, refresh, markRead,
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
