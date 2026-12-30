import { notifyOrgFeedInvalidation } from '../../lib/orgFeed'
import { invalidateStudentEvents } from '../../lib/studentEvents'
import { supabase } from '../../lib/supabase'
import type { UserProfile } from '../../lib/types'
import { eventParameters } from './draft'
import type { EventDraft, FormError } from './draft'

export type EventOwner = Pick<UserProfile, 'id' | 'org_id'>

const unconfirmed = {
  message: 'Creation could not be confirmed. Check the events list before trying again to avoid a duplicate.',
}

export async function createEvent(draft: EventDraft, owner: EventOwner): Promise<FormError | null> {
  try {
    const { data, error, status } = await supabase.rpc('create_event', eventParameters(draft))
      .single<{ event_id: string; org_id: number; created_by: number }>()
    if (error) {
      return status >= 400 && status < 500 && status !== 408 && status !== 406
        ? { message: error.message } : unconfirmed
    }
    if (!data?.event_id || data.org_id !== owner.org_id || data.created_by !== owner.id) {
      return unconfirmed
    }
    invalidateStudentEvents()
    notifyOrgFeedInvalidation()
    return null
  } catch {
    return unconfirmed
  }
}
