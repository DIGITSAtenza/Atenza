import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { UserProfile } from '../../lib/types'
import { EMPTY_DRAFT } from './model'
import type {
  AnnouncementDraft,
  AnnouncementEventOption,
  AnnouncementRow,
  BrowserNotificationState,
} from './model'
import { loadAnnouncementsData, publishAnnouncement } from './operations'
import { validateAnnouncementDraft } from './validation'

export function readBrowserNotificationState(): BrowserNotificationState {
  if (typeof Notification === 'undefined') { return 'unsupported' }
  const perm = Notification.permission
  if (perm === 'granted' || perm === 'denied' || perm === 'default') { return perm }
  return 'default'
}

export function useAnnouncements(
  profile: Pick<UserProfile, 'id' | 'org_id'> | null,
  onPublished?: () => void,
  client = supabase,
) {
  const scopeKey = profile ? `${profile.id}:${profile.org_id}` : ''
  const [items, setItems] = useState<AnnouncementRow[] | null>(null)
  const [itemsError, setItemsError] = useState<string | null>(null)
  const [events, setEvents] = useState<AnnouncementEventOption[]>([])
  const [eventsError, setEventsError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const [showComposer, setShowComposer] = useState(false)
  const [draft, setDraft] = useState<AnnouncementDraft>(EMPTY_DRAFT)
  const [composerError, setComposerError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const [browserNotifications, setBrowserNotifications] = useState<BrowserNotificationState>(
    () => readBrowserNotificationState(),
  )
  const [notificationFeedback, setNotificationFeedback] = useState<string | null>(null)

  const requestSeq = useRef(0)
  const activeScope = useRef(scopeKey)
  const submitting = useRef(false)

  const load = useCallback(async () => {
    const seq = ++requestSeq.current
    const requestedScope = activeScope.current
    setLoading(true)
    setItemsError(null)
    setEventsError(null)

    const result = await loadAnnouncementsData(client)
    if (requestSeq.current !== seq || activeScope.current !== requestedScope) {
      return
    }
    setItems(result.items)
    setItemsError(result.itemsError)
    setEvents(result.events)
    setEventsError(result.eventsError)
    setLoading(false)
  }, [client])

  useEffect(() => {
    activeScope.current = scopeKey
    requestSeq.current += 1
    submitting.current = false
    setItems(null)
    setItemsError(null)
    setEvents([])
    setEventsError(null)
    setShowComposer(false)
    setDraft(EMPTY_DRAFT)
    setComposerError(null)
    setSaving(false)
    setNotice(null)

    if (!scopeKey) {
      setLoading(false)
      return
    }
    void load()
  }, [scopeKey, load])

  const openComposer = useCallback(() => {
    setComposerError(null)
    setNotice(null)
    setShowComposer(true)
  }, [])

  const closeComposer = useCallback(() => {
    if (submitting.current) { return }
    setShowComposer(false)
    setComposerError(null)
  }, [])

  const updateDraft = useCallback((patch: Partial<AnnouncementDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }))
    setComposerError(null)
  }, [])

  const submit = useCallback(async () => {
    if (submitting.current) { return false }
    const validated = validateAnnouncementDraft(draft, events)
    if (!validated.ok) {
      setComposerError(validated.error)
      return false
    }

    const submitScope = activeScope.current
    submitting.current = true
    setSaving(true)
    setComposerError(null)

    try {
      const result = await publishAnnouncement(client, validated.value)
      if (activeScope.current !== submitScope) { return false }
      if (!result.ok) {
        setComposerError(result.error ?? 'Could not publish announcement. Please try again.')
        return false
      }
      setDraft(EMPTY_DRAFT)
      setShowComposer(false)
      setNotice('Announcement published and notifications sent.')
      void load()
      onPublished?.()
      return true
    } finally {
      submitting.current = false
      if (activeScope.current === submitScope) {
        setSaving(false)
      }
    }
  }, [client, draft, events, load, onPublished])

  const requestBrowserNotifications = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      setBrowserNotifications('unsupported')
      setNotificationFeedback('Browser notifications are not supported in this browser.')
      return
    }
    try {
      const permission = await Notification.requestPermission()
      const next: BrowserNotificationState =
        permission === 'granted' || permission === 'denied' ? permission : 'default'
      setBrowserNotifications(next)
      if (next === 'granted') {
        setNotificationFeedback('Browser notifications enabled.')
      } else if (next === 'denied') {
        setNotificationFeedback('Browser notifications are blocked. Enable them in your browser site settings.')
      } else {
        setNotificationFeedback('Browser notification permission was dismissed.')
      }
    } catch {
      setNotificationFeedback('Could not update browser notification permission.')
    }
  }, [])

  return {
    items,
    itemsError,
    events,
    eventsError,
    loading,
    showComposer,
    draft,
    composerError,
    saving,
    notice,
    browserNotifications,
    notificationFeedback,
    reload: load,
    openComposer,
    closeComposer,
    updateDraft,
    submit,
    requestBrowserNotifications,
  }
}
