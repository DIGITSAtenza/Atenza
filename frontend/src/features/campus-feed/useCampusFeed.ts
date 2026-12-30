import { useEffect, useState } from 'react'
import { loadFeedAnnouncements, loadFeedEvents } from './data'
import type { FeedAnnouncement } from './data'
import type { StudentEvent } from '../../lib/studentEvents'
import type { UserProfile } from '../../lib/types'

export interface FeedResource<T> {
  data: T[] | null | undefined
  count?: number | null
}

export function useCampusFeed(profile: UserProfile) {
  const [announcementResult, setAnnouncementResult] = useState<{ attempt: number; resource: FeedResource<FeedAnnouncement> }>({ attempt: -1, resource: { data: undefined } })
  const [eventResult, setEventResult] = useState<{ attempt: number; resource: FeedResource<StudentEvent> }>({ attempt: -1, resource: { data: undefined } })
  const [announcementAttempt, setAnnouncementAttempt] = useState(0)
  const [eventAttempt, setEventAttempt] = useState(0)
  const orgId = profile.org_id
  const announcements = announcementResult.attempt === announcementAttempt ? announcementResult.resource : { data: undefined }
  const events = eventResult.attempt === eventAttempt ? eventResult.resource : { data: undefined }

  useEffect(() => {
    let active = true
    void loadFeedAnnouncements(orgId, profile).then((result) => {
      if (active) { setAnnouncementResult({ attempt: announcementAttempt, resource: { data: result.data } }) }
    }).catch(() => {
      if (active) { setAnnouncementResult({ attempt: announcementAttempt, resource: { data: null } }) }
    })
    return () => { active = false }
  }, [orgId, profile, announcementAttempt])

  useEffect(() => {
    let active = true
    void loadFeedEvents(profile).then((result) => {
      if (active) { setEventResult({ attempt: eventAttempt, resource: { data: result.data, count: result.count ?? result.data?.length ?? null } }) }
    }).catch(() => {
      if (active) { setEventResult({ attempt: eventAttempt, resource: { data: null, count: null } }) }
    })
    return () => { active = false }
  }, [profile, eventAttempt])

  return {
    announcements,
    events,
    retryAnnouncements: () => setAnnouncementAttempt((attempt) => attempt + 1),
    retryEvents: () => setEventAttempt((attempt) => attempt + 1),
  }
}
