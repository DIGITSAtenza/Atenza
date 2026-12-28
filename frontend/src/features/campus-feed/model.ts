import type { StudentEvent } from '../../lib/studentEvents'
import type { Announcement } from '../../lib/types'

export type FeedPost = Pick<Announcement, 'id' | 'title' | 'message' | 'priority' | 'created_at' | 'event_id'>
export type FeedFilter = 'All' | 'Announcements' | 'Events' | 'Saved'
export type FeedEntry = { key: string; event?: StudentEvent; post?: FeedPost }
export type FeedLoadState<T> = T[] | null | undefined

export interface FeedComposition {
  announcements: FeedEntry[]
  calendar: FeedEntry[]
  all: FeedEntry[]
  upcoming: StudentEvent[]
  first: StudentEvent | undefined
}

export function composeFeed(posts: readonly FeedPost[] | null, events: readonly StudentEvent[] | null, today: string): FeedComposition {
  const upcoming = (events ?? []).filter((event) => event.event_date >= today && !['completed', 'cancelled'].includes(event.status ?? ''))
  const announcements = (posts ?? []).map((post) => ({
    key: `post:${post.id}`,
    post,
    event: events?.find((event) => event.event_id === post.event_id),
  }))
  const calendar = upcoming.map((event) => ({ key: `event:${event.event_id}`, event }))
  const first = upcoming[0]
  const all = [
    ...announcements.filter((entry) => entry.post?.priority === 'urgent'),
    ...calendar.slice(0, 1),
    ...announcements.filter((entry) => entry.post?.priority !== 'urgent'),
    ...calendar.slice(1),
  ]
  return { announcements, calendar, all, upcoming, first }
}

export function selectFeedEntries(
  composition: FeedComposition,
  filter: string,
  savedKeys: readonly string[],
  postId: string | null,
): FeedEntry[] {
  if (postId) { return composition.announcements.filter((entry) => String(entry.post?.id) === postId) }
  if (filter === 'Saved') { return composition.all.filter((entry) => savedKeys.includes(entry.key)) }
  if (filter === 'Announcements') { return composition.announcements }
  if (filter === 'Events') { return composition.calendar }
  return composition.all
}

export function canShowEmptyFeed(
  filter: string,
  posts: FeedLoadState<FeedPost>,
  events: FeedLoadState<StudentEvent>,
  visibleCount: number,
  postId: string | null,
): boolean {
  if (visibleCount > 0) { return false }
  if (postId || filter === 'Announcements') { return Array.isArray(posts) }
  if (filter === 'Events') { return Array.isArray(events) }
  return Array.isArray(posts) && Array.isArray(events)
}
