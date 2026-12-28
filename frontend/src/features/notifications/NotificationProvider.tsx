import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from '../../context/AuthContext'
import { notificationSource } from './data'
import type { NotificationView } from './data'
import { createNotificationStore } from './store'

const NotificationContext = createContext<ReturnType<typeof createNotificationStore> | null>(null)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { profile, user } = useAuth()
  const userId = profile && profile.auth_user_id === user?.id ? profile.id : undefined
  const orgId = profile?.org_id
  const store = useMemo(() => createNotificationStore(
    userId !== undefined && orgId !== undefined ? notificationSource(userId, orgId) : null,
  ), [userId, orgId])
  useEffect(() => store.start(), [store])
  return <NotificationContext.Provider value={store}>{children}</NotificationContext.Provider>
}

function useStore() {
  const store = useContext(NotificationContext)
  if (!store) { throw new Error('Missing NotificationProvider') }
  return store
}

export function useUnreadCount() {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, () => store.getSnapshot().unread)
}

export function useNotifications(view: NotificationView) {
  const store = useStore()
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)
  useEffect(() => store.observe(view), [store, view])
  const list = state.lists[view]
  const reminders = view === 'reminders'
  return {
    items: list.items,
    unread: state.unread,
    failed: list.failed || (!reminders && state.countFailed),
    saving: state.saving,
    readError: state.readError === (reminders ? 'reminders' : 'all'),
    markRead: () => store.markRead(reminders ? (list.items ?? []).map(item => item.id) : 'all'),
    refresh: store.refresh,
  }
}
