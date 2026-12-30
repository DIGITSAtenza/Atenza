import type { Announcement } from '../../lib/types'

export type AnnouncementPriority = 'normal' | 'high' | 'urgent'

export interface AnnouncementRow extends Announcement {
  events?: { event_name: string } | null
}

export interface AnnouncementEventOption {
  event_id: string
  event_name: string
  event_date: string
}

export interface AnnouncementDraft {
  event_id: string
  title: string
  message: string
  priority: AnnouncementPriority
}

export interface ValidatedAnnouncementInput {
  event_id: string
  title: string
  message: string | null
  priority: AnnouncementPriority
}

export type BrowserNotificationState = 'unsupported' | 'default' | 'granted' | 'denied'

export const MAX_TITLE_LENGTH = 160
export const MAX_MESSAGE_LENGTH = 2000

export const ALLOWED_PRIORITIES: readonly AnnouncementPriority[] = ['normal', 'high', 'urgent']

export const EMPTY_DRAFT: AnnouncementDraft = {
  event_id: '',
  title: '',
  message: '',
  priority: 'normal',
}

export const PRIORITY_CLASS: Record<string, string> = {
  high: 'status-late',
  urgent: 'status-absent',
  normal: 'status-present',
}

export const PRIORITY_LABEL: Record<string, string> = {
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
}
