import { useEffect, useState } from 'react'
import { loadFeedAnnouncements, loadFeedEvents, loadFeedReminders, markFeedRemindersRead } from './data'
import type { FeedAnnouncement, FeedReminder } from './data'
import type { StudentEvent } from '../../lib/studentEvents'
import type { UserProfile } from '../../lib/types'

export interface FeedResource<T> {
  data: T[] | null | undefined
  count?: number | null
}

export function useCampusFeed(profile: UserProfile) {
  const [announcementResult, setAnnouncementResult] = useState<{ attempt: number; resource: FeedResource<FeedAnnouncement> }>({ attempt: -1, resource: { data: undefined } })
  const [eventResult, setEventResult] = useState<{ attempt: number; resource: FeedResource<StudentEvent> }>({ attempt: -1, resource: { data: undefined } })
  const [reminderResult, setReminderResult] = useState<{ attempt: number; resource: FeedResource<FeedReminder> }>({ attempt: -1, resource: { data: undefined } })
  const [savingReminders, setSavingReminders] = useState(false)
  const [reminderActionError, setReminderActionError] = useState(false)
  const [announcementAttempt, setAnnouncementAttempt] = useState(0)
  const [eventAttempt, setEventAttempt] = useState(0)
  const [reminderAttempt, setReminderAttempt] = useState(0)
  const { org_id: orgId, id: userId } = profile
  const announcements = announcementResult.attempt === announcementAttempt ? announcementResult.resource : { data: undefined }
  const events = eventResult.attempt === eventAttempt ? eventResult.resource : { data: undefined }
  const reminders = reminderResult.attempt === reminderAttempt ? reminderResult.resource : { data: undefined }

  useEffect(() => {
    let active = true
    void loadFeedAnnouncements(orgId).then((result) => {
      if (active) { setAnnouncementResult({ attempt: announcementAttempt, resource: { data: result.data } }) }
    }).catch(() => {
      if (active) { setAnnouncementResult({ attempt: announcementAttempt, resource: { data: null } }) }
    })
    return () => { active = false }
  }, [orgId, announcementAttempt])

  useEffect(() => {
    let active = true
    void loadFeedEvents(profile).then((result) => {
      if (active) { setEventResult({ attempt: eventAttempt, resource: { data: result.data, count: result.count ?? result.data?.length ?? null } }) }
    }).catch(() => {
      if (active) { setEventResult({ attempt: eventAttempt, resource: { data: null, count: null } }) }
    })
    return () => { active = false }
  }, [profile, eventAttempt])

  useEffect(() => {
    let active = true
    void loadFeedReminders(orgId, userId).then((result) => {
      if (active) { setReminderResult({ attempt: reminderAttempt, resource: { data: result.data } }) }
    }).catch(() => {
      if (active) { setReminderResult({ attempt: reminderAttempt, resource: { data: null } }) }
    })
    return () => { active = false }
  }, [orgId, userId, reminderAttempt])

  async function markRemindersRead(ids: number[]) {
    setSavingReminders(true)
    const saved = await markFeedRemindersRead(orgId, userId, ids).catch(() => false)
    setSavingReminders(false)
    setReminderActionError(!saved)
    if (saved) {
      setReminderResult({ attempt: reminderAttempt, resource: { data: [] } })
      window.dispatchEvent(new Event('atenza:notifications-read'))
    }
  }

  return {
    announcements,
    events,
    reminders,
    savingReminders,
    reminderActionError,
    markRemindersRead,
    retryAnnouncements: () => setAnnouncementAttempt((attempt) => attempt + 1),
    retryEvents: () => setEventAttempt((attempt) => attempt + 1),
    retryReminders: () => {
      setReminderActionError(false)
      setReminderAttempt((attempt) => attempt + 1)
    },
  }
}
