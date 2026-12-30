import type { SupabaseClient } from '@supabase/supabase-js'
import { manilaDate } from '../../lib/attendanceDate'
import { buildQrPayload, generateQrDataUrl } from '../../lib/qr'
import { supabase } from '../../lib/supabase'
import type { StudentEvent } from '../../lib/studentEvents'
import type { UserProfile } from '../../lib/types'
import type { QrPreparationState } from './model'
import { ineligibleReasonMessage, isEligibleForQr } from './selection'

const EVENT_COLUMNS =
  'id,org_id,event_id,event_name,event_date,status,description,venue,has_am_session,has_pm_session,am_timein_start,am_timein_cutoff,pm_timein_start,pm_timein_cutoff'

export interface PrepareQrDependencies {
  client?: SupabaseClient
  today?: string
  renderQr?: (text: string) => Promise<string>
}

export async function fetchLiveEventForQr(
  profile: Pick<UserProfile, 'org_id'>,
  eventId: string,
  client: SupabaseClient = supabase,
): Promise<{ data: StudentEvent | null; error: string | null }> {
  try {
    const { data, error } = await client
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('org_id', profile.org_id)
      .eq('event_id', eventId)
      .maybeSingle<StudentEvent>()
    if (error) {
      return { data: null, error: error.message }
    }
    return { data: data ?? null, error: null }
  } catch (error) {
    return {
      data: null,
      error: error instanceof Error ? error.message : 'Unable to reach the server.',
    }
  }
}

export async function prepareAttendanceQr(
  profile: UserProfile,
  eventId: string,
  deps: PrepareQrDependencies = {},
): Promise<Exclude<QrPreparationState, { status: 'idle' } | { status: 'loading' }>> {
  const trimmedId = eventId.trim()
  if (!trimmedId) {
    return {
      status: 'error',
      kind: 'not-found',
      message: 'Choose an event to show your attendance QR code.',
      retryable: false,
    }
  }

  const client = deps.client ?? supabase
  const today = deps.today ?? manilaDate()
  const renderQr = deps.renderQr ?? generateQrDataUrl

  const { data, error } = await fetchLiveEventForQr(profile, trimmedId, client)
  if (error) {
    return {
      status: 'error',
      kind: 'network-error',
      message: 'Could not verify this event right now. Check your connection and try again.',
      retryable: true,
    }
  }

  if (!data || (typeof data.org_id === 'number' && data.org_id !== profile.org_id)) {
    return {
      status: 'error',
      kind: 'not-found',
      message: 'This event was not found in your current organization. Choose another event.',
      retryable: false,
    }
  }

  if (!isEligibleForQr(data, today)) {
    return {
      status: 'error',
      kind: 'ineligible',
      message: ineligibleReasonMessage(data, today),
      retryable: false,
      event: data,
    }
  }

  try {
    const payload = JSON.stringify(buildQrPayload(profile, data))
    const src = await renderQr(payload)
    if (!src) {
      return {
        status: 'error',
        kind: 'render-error',
        message: 'Could not generate your QR code image. Please try again.',
        retryable: true,
        event: data,
      }
    }
    return {
      status: 'ready',
      code: { event: data, src },
    }
  } catch {
    return {
      status: 'error',
      kind: 'render-error',
      message: 'Could not generate your QR code image. Please try again.',
      retryable: true,
      event: data,
    }
  }
}
