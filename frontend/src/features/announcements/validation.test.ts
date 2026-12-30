import { describe, expect, it } from 'vitest'
import { EMPTY_DRAFT, MAX_MESSAGE_LENGTH, MAX_TITLE_LENGTH } from './model'
import { announcementErrorMessage, hasDraftContent, validateAnnouncementDraft } from './validation'

describe('announcement validation', () => {
  const events = [{ event_id: 'EVT-1', event_name: 'General Assembly', event_date: '2026-08-20' }]

  it('rejects a stale event when the current workspace has no available events', () => {
    expect(validateAnnouncementDraft({ ...EMPTY_DRAFT, event_id: 'EVT-1', title: 'Update' }, [])).toEqual({
      ok: false,
      error: 'The selected event is not available in this organization.',
    })
  })

  it('validates required event, trimmed title, optional message, and priority', () => {
    expect(validateAnnouncementDraft(EMPTY_DRAFT, events)).toEqual({
      ok: false,
      error: 'Please select an event for this announcement.',
    })

    expect(
      validateAnnouncementDraft({ ...EMPTY_DRAFT, event_id: 'EVT-OTHER', title: 'Hi' }, events),
    ).toEqual({
      ok: false,
      error: 'The selected event is not available in this organization.',
    })

    expect(
      validateAnnouncementDraft({ ...EMPTY_DRAFT, event_id: 'EVT-1', title: '   ' }, events),
    ).toEqual({
      ok: false,
      error: 'Please enter an announcement title.',
    })

    expect(
      validateAnnouncementDraft(
        { ...EMPTY_DRAFT, event_id: 'EVT-1', title: 'a'.repeat(MAX_TITLE_LENGTH + 1) },
        events,
      ),
    ).toEqual({
      ok: false,
      error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
    })

    expect(
      validateAnnouncementDraft(
        {
          ...EMPTY_DRAFT,
          event_id: 'EVT-1',
          title: 'Room change',
          message: 'b'.repeat(MAX_MESSAGE_LENGTH + 1),
        },
        events,
      ),
    ).toEqual({
      ok: false,
      error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
    })

    expect(
      validateAnnouncementDraft(
        {
          event_id: ' EVT-1 ',
          title: '  Room 401  ',
          message: '   ',
          priority: 'high',
        },
        events,
      ),
    ).toEqual({
      ok: true,
      value: {
        event_id: 'EVT-1',
        title: 'Room 401',
        message: null,
        priority: 'high',
      },
    })
  })

  it('detects non-empty drafts and translates database errors safely', () => {
    expect(hasDraftContent(EMPTY_DRAFT)).toBe(false)
    expect(hasDraftContent({ ...EMPTY_DRAFT, title: 'Hello' })).toBe(true)

    expect(announcementErrorMessage('Officer access required', 'fallback')).toContain('permission')
    expect(announcementErrorMessage('Event not found', 'fallback')).toContain('could not be found')
    expect(announcementErrorMessage('Failed to fetch', 'fallback')).toContain('connection')
    expect(announcementErrorMessage('unrecognized sql detail', 'fallback')).toBe('fallback')
  })
})
