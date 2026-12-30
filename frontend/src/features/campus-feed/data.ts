import { loadOrgFeed } from '../../lib/orgFeed'
import { studentEvents } from '../../lib/studentEvents'
import { supabase } from '../../lib/supabase'
import type { StudentEvent } from '../../lib/studentEvents'
import type { Announcement, UserProfile } from '../../lib/types'

export type FeedAnnouncement = Pick<Announcement, 'id' | 'title' | 'message' | 'priority' | 'created_at' | 'event_id'>

export interface CampusSearchRow {
  title: string
  to: string
  kind: 'Event' | 'Announcement'
}

export async function loadFeedAnnouncements(
  orgId: number,
  profile?: UserProfile,
): Promise<{ data: FeedAnnouncement[] | null; error: boolean }> {
  if (profile && profile.org_id === orgId) {
    const feed = await loadOrgFeed(profile)
    if (feed) {
      return { data: feed.announcements, error: false }
    }
  }
  const { data, error } = await supabase.from('announcements')
    .select('id,title,message,priority,created_at,event_id')
    .eq('org_id', orgId).order('created_at', { ascending: false }).limit(50)
  return { data: error ? null : data ?? [], error: !!error }
}

export async function loadFeedEvents(profile: UserProfile): Promise<{ data: StudentEvent[] | null; count: number | null; error: boolean }> {
  const { data, count, error } = await studentEvents(profile)
  return { data: error ? null : [...(data ?? [])].reverse(), count, error: !!error }
}

export async function searchCampusFeed(profile: UserProfile): Promise<{ rows: CampusSearchRow[]; error: boolean }> {
  const feed = await loadOrgFeed(profile)
  if (feed) {
    return {
      error: false,
      rows: [
        ...feed.events.map((event) => ({
          title: event.event_name,
          to: `/events/${encodeURIComponent(event.event_id)}`,
          kind: 'Event' as const,
        })),
        ...feed.announcements.map((post) => ({
          title: String(post.title),
          to: `/?post=${post.id}`,
          kind: 'Announcement' as const,
        })),
      ],
    }
  }
  const [events, posts] = await Promise.all([
    studentEvents(profile),
    supabase.from('announcements').select('title,id').eq('org_id', profile.org_id)
      .order('created_at', { ascending: false }).limit(50),
  ])
  return {
    error: !!events.error || !!posts.error,
    rows: [
      ...(events.data ?? []).map((event) => ({
        title: event.event_name,
        to: `/events/${encodeURIComponent(event.event_id)}`,
        kind: 'Event' as const,
      })),
      ...(posts.data ?? []).map((post) => ({ title: String(post.title), to: `/?post=${post.id}`, kind: 'Announcement' as const })),
    ],
  }
}
