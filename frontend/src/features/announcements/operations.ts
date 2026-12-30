import type { SupabaseClient } from '@supabase/supabase-js'
import { notifyOrgFeedInvalidation } from '../../lib/orgFeed'
import type { AnnouncementEventOption, AnnouncementRow, ValidatedAnnouncementInput } from './model'
import { announcementErrorMessage } from './validation'

export interface AnnouncementsLoadResult {
  items: AnnouncementRow[] | null
  itemsError: string | null
  events: AnnouncementEventOption[]
  eventsError: string | null
}

export interface PublishAnnouncementResult {
  ok: boolean
  error: string | null
}

export async function loadAnnouncementsData(client: SupabaseClient, orgId: number): Promise<AnnouncementsLoadResult> {
  try {
    const [annRes, eventsRes] = await Promise.all([
      client
        .from('announcements')
        .select('*, events(event_name)')
        .eq('org_id', orgId)
        .order('created_at', { ascending: false })
        .limit(50)
        .returns<AnnouncementRow[]>(),
      client
        .from('events')
        .select('event_id, event_name, event_date')
        .eq('org_id', orgId)
        .order('event_date', { ascending: false })
        .returns<AnnouncementEventOption[]>(),
    ])

    return {
      items: annRes.error ? null : (annRes.data ?? []),
      itemsError: annRes.error
        ? announcementErrorMessage(annRes.error.message, 'Could not load announcements. Please try again.')
        : null,
      events: eventsRes.error ? [] : (eventsRes.data ?? []),
      eventsError: eventsRes.error
        ? announcementErrorMessage(eventsRes.error.message, 'Could not load events for the composer.')
        : null,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const friendly = announcementErrorMessage(message, 'Could not load announcements. Please try again.')
    return {
      items: null,
      itemsError: friendly,
      events: [],
      eventsError: null,
    }
  }
}

export async function publishAnnouncement(
  client: SupabaseClient,
  input: ValidatedAnnouncementInput,
): Promise<PublishAnnouncementResult> {
  try {
    const { error } = await client.rpc('create_announcement', {
      p_event_id: input.event_id,
      p_title: input.title,
      p_message: input.message,
      p_priority: input.priority,
    })
    if (error) {
      return {
        ok: false,
        error: announcementErrorMessage(error.message, 'Could not publish announcement. Please try again.'),
      }
    }
    notifyOrgFeedInvalidation()
    return { ok: true, error: null }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    return {
      ok: false,
      error: announcementErrorMessage(message, 'Could not publish announcement. Please try again.'),
    }
  }
}
