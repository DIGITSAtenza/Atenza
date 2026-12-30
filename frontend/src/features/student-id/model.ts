import type { StudentEvent } from '../../lib/studentEvents'

export type QrFailureKind = 'not-found' | 'ineligible' | 'network-error' | 'render-error'

export interface PreparedQrCode {
  event: StudentEvent
  src: string
}

export type QrPreparationState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; code: PreparedQrCode }
  | {
      status: 'error'
      kind: QrFailureKind
      message: string
      retryable: boolean
      event?: StudentEvent
    }

export type EventsLoadState =
  | { status: 'loading' }
  | { status: 'ready'; events: StudentEvent[] }
  | { status: 'error'; message: string }

export type DownloadState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; message: string }
  | { status: 'error'; message: string }
