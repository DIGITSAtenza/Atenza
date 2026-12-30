import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import type { AnnouncementsLoadResult } from './operations'
import { validateAnnouncementDraft } from './validation'

export function readBrowserNotificationState(): BrowserNotificationState {
  if (typeof Notification === 'undefined') { return 'unsupported' }
  const perm = Notification.permission
  if (perm === 'granted' || perm === 'denied' || perm === 'default') { return perm }
  return 'default'
}

interface ScopedAnnouncements {
  scopeKey: string
  attempt: number
  data: AnnouncementsLoadResult
}

interface ScopedComposer {
  scopeKey: string
  open: boolean
  draft: AnnouncementDraft
  error: string | null
  saving: boolean
  notice: string | null
}

function emptyComposer(scopeKey: string): ScopedComposer {
  return {
    scopeKey,
    open: false,
    draft: EMPTY_DRAFT,
    error: null,
    saving: false,
    notice: null,
  }
}

export function useAnnouncements(
  profile: Pick<UserProfile, 'id' | 'org_id'> | null,
  onPublished?: () => void,
  client = supabase,
) {
  const orgId = profile?.org_id
  const scopeKey = profile && orgId ? `${profile.id}:${orgId}` : ''
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<ScopedAnnouncements | null>(null)
  const [composerState, setComposerState] = useState<ScopedComposer>(() => emptyComposer(scopeKey))
  const [browserNotifications, setBrowserNotifications] = useState<BrowserNotificationState>(
    () => readBrowserNotificationState(),
  )
  const [notificationFeedback, setNotificationFeedback] = useState<string | null>(null)

  const requestSeq = useRef(0)
  const activeScope = useRef(scopeKey)
  const submitting = useRef(false)

  useEffect(() => {
    activeScope.current = scopeKey
    submitting.current = false
  }, [scopeKey])

  useEffect(() => {
    if (!orgId) { return undefined }
    const seq = ++requestSeq.current
    const reqScope = scopeKey
    const reqAttempt = attempt
    let active = true

    void loadAnnouncementsData(client, orgId).then((result) => {
      if (!active || requestSeq.current !== seq || activeScope.current !== reqScope) {
        return
      }
      setLoaded({ scopeKey: reqScope, attempt: reqAttempt, data: result })
    })

    return () => { active = false }
  }, [scopeKey, orgId, attempt, client])

  const isCurrent = loaded !== null && loaded.scopeKey === scopeKey && loaded.attempt === attempt
  const loading = Boolean(scopeKey) && !isCurrent
  const items: AnnouncementRow[] | null = isCurrent ? loaded.data.items : null
  const itemsError: string | null = isCurrent ? loaded.data.itemsError : null
  const events = useMemo<AnnouncementEventOption[]>(
    () => (isCurrent ? loaded.data.events : []),
    [isCurrent, loaded],
  )
  const eventsError: string | null = isCurrent ? loaded.data.eventsError : null

  const composer = composerState.scopeKey === scopeKey ? composerState : emptyComposer(scopeKey)

  const reload = useCallback(() => {
    setAttempt((n) => n + 1)
  }, [])

  const openComposer = useCallback(() => {
    setComposerState((prev) => {
      const base = prev.scopeKey === scopeKey ? prev : emptyComposer(scopeKey)
      return { ...base, open: true, error: null, notice: null }
    })
  }, [scopeKey])

  const closeComposer = useCallback(() => {
    if (submitting.current) { return }
    setComposerState((prev) => {
      const base = prev.scopeKey === scopeKey ? prev : emptyComposer(scopeKey)
      return { ...base, open: false, error: null }
    })
  }, [scopeKey])

  const updateDraft = useCallback((patch: Partial<AnnouncementDraft>) => {
    setComposerState((prev) => {
      const base = prev.scopeKey === scopeKey ? prev : emptyComposer(scopeKey)
      return { ...base, draft: { ...base.draft, ...patch }, error: null }
    })
  }, [scopeKey])

  const submit = useCallback(async () => {
    if (submitting.current) { return false }
    const validated = validateAnnouncementDraft(composer.draft, events)
    if (!validated.ok) {
      setComposerState((prev) => {
        const base = prev.scopeKey === scopeKey ? prev : emptyComposer(scopeKey)
        return { ...base, error: validated.error }
      })
      return false
    }

    const submitScope = activeScope.current
    submitting.current = true
    setComposerState((prev) => {
      const base = prev.scopeKey === submitScope ? prev : emptyComposer(submitScope)
      return { ...base, saving: true, error: null }
    })

    try {
      const result = await publishAnnouncement(client, validated.value)
      if (activeScope.current !== submitScope) { return false }
      if (!result.ok) {
        setComposerState((prev) => {
          const base = prev.scopeKey === submitScope ? prev : emptyComposer(submitScope)
          return {
            ...base,
            error: result.error ?? 'Could not publish announcement. Please try again.',
          }
        })
        return false
      }
      setComposerState({
        scopeKey: submitScope,
        open: false,
        draft: EMPTY_DRAFT,
        error: null,
        saving: false,
        notice: 'Announcement published and notifications sent.',
      })
      setAttempt((n) => n + 1)
      onPublished?.()
      return true
    } finally {
      submitting.current = false
      if (activeScope.current === submitScope) {
        setComposerState((prev) =>
          prev.scopeKey === submitScope ? { ...prev, saving: false } : prev,
        )
      }
    }
  }, [client, composer.draft, events, scopeKey, onPublished])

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
    showComposer: composer.open,
    draft: composer.draft,
    composerError: composer.error,
    saving: composer.saving,
    notice: composer.notice,
    browserNotifications,
    notificationFeedback,
    reload,
    openComposer,
    closeComposer,
    updateDraft,
    submit,
    requestBrowserNotifications,
  }
}
