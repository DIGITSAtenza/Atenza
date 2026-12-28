import { describe, expect, it } from 'vitest'
import { canShowEmptyFeed, composeFeed, selectFeedEntries } from './model'
import type { FeedPost } from './model'
import type { StudentEvent } from '../../lib/studentEvents'

const event = (eventId: string, eventDate: string, status: string | null = 'upcoming'): StudentEvent => ({
  id: eventId.length,
  event_id: eventId,
  event_name: eventId,
  event_date: eventDate,
  status,
  description: '',
  venue: '',
  has_am_session: 1,
  has_pm_session: 0,
  am_timein_start: '08:00',
  am_timein_cutoff: '09:00',
  pm_timein_start: null,
  pm_timein_cutoff: null,
})

const post = (id: number, priority: string = 'normal', eventId: string = ''): FeedPost => ({
  id,
  title: `Announcement ${id}`,
  message: 'Campus update',
  priority,
  created_at: '2026-01-01T00:00:00Z',
  event_id: eventId,
})

describe('campus feed model', () => {
  it('keeps announcements readable without promoting a closed or past event', () => {
    const feed = composeFeed([post(1, 'urgent', 'closed'), post(2, 'normal', 'past')],
      [event('closed', '2026-01-02', 'completed'), event('past', '2025-12-31')], '2026-01-01')
    expect(feed.announcements).toHaveLength(2)
    expect(feed.all.every(entry => !entry.event)).toBe(true)
  })

  it('orders urgent announcements, the nearest event, other announcements, then remaining events', () => {
    const feed = composeFeed(
      [post(1, 'normal', 'event-1'), post(2, 'urgent')],
      [event('past', '2025-12-31'), event('event-1', '2026-01-02'), event('event-2', '2026-01-03'), event('cancelled', '2026-01-04', 'cancelled')],
      '2026-01-01',
    )
    expect(feed.all.map((entry) => entry.key)).toEqual(['post:2', 'event:event-1', 'post:1', 'event:event-2'])
    expect(feed.announcements[0]?.event?.event_id).toBe('event-1')
  })

  it('filters by feed type, saved keys, and linked announcement id', () => {
    const feed = composeFeed([post(8)], [event('event-1', '2026-01-02')], '2026-01-01')
    expect(selectFeedEntries(feed, 'Announcements', [], null).map((entry) => entry.key)).toEqual(['post:8'])
    expect(selectFeedEntries(feed, 'Saved', ['event:event-1'], null).map((entry) => entry.key)).toEqual(['event:event-1'])
    expect(selectFeedEntries(feed, 'All', [], '8').map((entry) => entry.key)).toEqual(['post:8'])
  })

  it('shows an empty state only after the relevant source has loaded successfully', () => {
    const feed = composeFeed([], [], '2026-01-01')
    expect(canShowEmptyFeed('All', [], undefined, 0, null)).toBe(false)
    expect(canShowEmptyFeed('All', [], null, 0, null)).toBe(false)
    expect(canShowEmptyFeed('Announcements', [], null, 0, null)).toBe(true)
    expect(canShowEmptyFeed('Events', null, [], 0, null)).toBe(true)
    expect(canShowEmptyFeed('Saved', [], [], 0, null)).toBe(true)
    expect(canShowEmptyFeed('All', [], [], 1, null)).toBe(false)
    expect(feed.all).toEqual([])
  })
})
