import { invalidateOrgFeedCache, loadOrgFeed } from './orgFeed'
import { supabase } from './supabase'
import type { UserProfile } from './types'

// Only display data. Scanner eligibility and management screens always query live.
const columns = 'id,org_id,event_id,event_name,event_date,status,description,venue,has_am_session,has_pm_session,am_timein_start,am_timein_cutoff,pm_timein_start,pm_timein_cutoff'
export interface StudentEvent {
  id: number
  org_id?: number
  event_id: string
  event_name: string
  event_date: string
  status: string | null
  description: string | null
  venue: string | null
  has_am_session: number
  has_pm_session: number
  am_timein_start: string | null
  am_timein_cutoff: string | null
  pm_timein_start: string | null
  pm_timein_cutoff: string | null
}

async function fetchEvents(profile: UserProfile, options?: { fresh?: boolean }) {
  const feed = await loadOrgFeed(profile, options)
  if (feed) {
    return { data: feed.events, count: feed.totalEvents, error: null }
  }
  return await supabase.from('events').select(columns, { count: 'exact' })
    .eq('org_id', profile.org_id).order('event_date', { ascending: false }).order('id', { ascending: false }).limit(200)
    .returns<StudentEvent[]>()
}

let pending = new WeakMap<UserProfile, ReturnType<typeof fetchEvents>>()
export function invalidateStudentEvents() {
  pending = new WeakMap()
  invalidateOrgFeedCache()
}

export function studentEvents(profile: UserProfile, options?: { fresh?: boolean }) {
  const existing = pending.get(profile)
  if (!options?.fresh && existing) { return existing }
  const request = fetchEvents(profile, options).finally(() => {
    if (pending.get(profile) === request) { pending.delete(profile) }
  })
  pending.set(profile, request)
  return request
}

export async function eventForQr(profile: UserProfile, id: string) {
  const { data, error } = await studentEvents(profile)
  const event = data?.find(row => row.event_id === id)
  if (error || event) {return { data: event, error }}
  // The link may refer to an older event or one created since the last fetch.
  return await supabase.from('events').select(columns).eq('org_id', profile.org_id).eq('event_id', id).maybeSingle()
}
