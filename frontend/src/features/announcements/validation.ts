import { ALLOWED_PRIORITIES, MAX_MESSAGE_LENGTH, MAX_TITLE_LENGTH } from './model'
import type {
  AnnouncementDraft,
  AnnouncementEventOption,
  AnnouncementPriority,
  ValidatedAnnouncementInput,
} from './model'

export type ValidationResult =
  | { ok: true; value: ValidatedAnnouncementInput }
  | { ok: false; error: string }

export function hasDraftContent(draft: AnnouncementDraft): boolean {
  return Boolean(
    draft.event_id.trim() ||
    draft.title.trim() ||
    draft.message.trim() ||
    draft.priority !== 'normal',
  )
}

export function validateAnnouncementDraft(
  draft: AnnouncementDraft,
  events?: readonly AnnouncementEventOption[],
): ValidationResult {
  const event_id = draft.event_id.trim()
  if (!event_id) {
    return { ok: false, error: 'Please select an event for this announcement.' }
  }
  if (events && events.length > 0 && !events.some((ev) => ev.event_id === event_id)) {
    return { ok: false, error: 'The selected event is not available in this organization.' }
  }

  const title = draft.title.trim()
  if (!title) {
    return { ok: false, error: 'Please enter an announcement title.' }
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return { ok: false, error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.` }
  }

  const trimmedMessage = draft.message.trim()
  if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.` }
  }

  const priority = draft.priority.trim().toLowerCase() as AnnouncementPriority
  if (!ALLOWED_PRIORITIES.includes(priority)) {
    return { ok: false, error: 'Please choose a valid priority level.' }
  }

  return {
    ok: true,
    value: {
      event_id,
      title,
      message: trimmedMessage || null,
      priority,
    },
  }
}

export function announcementErrorMessage(raw: string | null | undefined, fallback: string): string {
  const text = (raw ?? '').trim()
  if (!text) { return fallback }
  const lower = text.toLowerCase()
  if (lower.includes('officer access required') || lower.includes('permission denied') || lower.includes('row-level security')) {
    return 'You do not have permission to post announcements in this organization.'
  }
  if (lower.includes('event not found')) {
    return 'The selected event could not be found in this organization. Refresh and try again.'
  }
  if (lower.includes('title is required')) {
    return 'Please enter an announcement title.'
  }
  if (lower.includes('title must be')) {
    return `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`
  }
  if (lower.includes('message must be')) {
    return `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`
  }
  if (lower.includes('invalid announcement priority')) {
    return 'Please choose a valid priority level.'
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network')) {
    return 'Unable to reach the server. Check your connection and try again.'
  }
  return fallback
}
