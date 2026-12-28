export const SESSION_TYPES = ['am_in', 'am_out', 'pm_in', 'pm_out'] as const
export type SessionType = (typeof SESSION_TYPES)[number]

export interface ScanRequest {
  qr_data?: unknown
  event_id?: unknown
  session_type?: unknown
  scan_time?: unknown
  client_scan_id?: unknown
  org_id?: unknown
  scanned_by?: unknown
  note?: unknown
}

export interface ParsedScan {
  studentId: string
  eventId: string
  sessionType: SessionType
  scanTime?: string
  clientScanId?: string
  orgId?: number
  scannedBy?: number
  note?: string
}

export class ScanValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScanValidationError'
  }
}

const STUDENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isSessionType(value: string): value is SessionType {
  return SESSION_TYPES.some((session) => session === value)
}

/**
 * Validate the legacy scan payload. QR data is the JSON string produced by
 * `lib/qr.ts` / the legacy UI: `{studentId, eventId, ...}`.
 */
export function parseScanRequest(input: ScanRequest): ParsedScan {
  const qrData = typeof input.qr_data === 'string' ? input.qr_data : ''
  const eventId = typeof input.event_id === 'string' ? input.event_id.trim() : ''
  if (!qrData || !eventId) {
    throw new ScanValidationError('QR data and Event ID required')
  }

  let payload: unknown
  try {
    payload = JSON.parse(qrData)
  } catch {
    throw new ScanValidationError('Invalid QR code format')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ScanValidationError('Invalid QR code format')
  }

  const rawStudentId = 'studentId' in payload ? payload.studentId : undefined
  const studentId = typeof rawStudentId === 'string' ? rawStudentId.trim() : ''
  if (!studentId) {
    throw new ScanValidationError('Invalid student ID in QR code')
  }
  if (!STUDENT_ID_PATTERN.test(studentId)) {
    throw new ScanValidationError('Invalid student ID in QR code')
  }

  const rawEventId = 'eventId' in payload ? payload.eventId : undefined
  const qrEventId = typeof rawEventId === 'string' ? rawEventId : ''
  if (qrEventId !== eventId) {
    throw new ScanValidationError('QR code is for a different event')
  }

  const sessionType = typeof input.session_type === 'string' ? input.session_type : 'am_in'
  if (!isSessionType(sessionType)) {
    throw new ScanValidationError(`Invalid session type ${sessionType}`)
  }

  let scanTime: string | undefined
  if (input.scan_time !== undefined && input.scan_time !== null && input.scan_time !== '') {
    if (typeof input.scan_time !== 'string' || Number.isNaN(Date.parse(input.scan_time))) {
      throw new ScanValidationError('Invalid scan_time')
    }
    scanTime = input.scan_time
  }

  let clientScanId: string | undefined
  if (input.client_scan_id !== undefined && input.client_scan_id !== null && input.client_scan_id !== '') {
    if (typeof input.client_scan_id !== 'string' || !UUID_PATTERN.test(input.client_scan_id.trim())) {
      throw new ScanValidationError('Invalid client_scan_id')
    }
    clientScanId = input.client_scan_id.trim()
  }

  let orgId: number | undefined
  if (input.org_id !== undefined && input.org_id !== null) {
    if (typeof input.org_id !== 'number' || !Number.isSafeInteger(input.org_id) || input.org_id <= 0) {
      throw new ScanValidationError('Invalid org_id')
    }
    orgId = input.org_id
  }

  let scannedBy: number | undefined
  if (input.scanned_by !== undefined && input.scanned_by !== null) {
    if (typeof input.scanned_by !== 'number' || !Number.isSafeInteger(input.scanned_by) || input.scanned_by <= 0) {
      throw new ScanValidationError('Invalid scanned_by')
    }
    scannedBy = input.scanned_by
  }

  let note: string | undefined
  if (input.note !== undefined && input.note !== null) {
    if (typeof input.note === 'string') {
      const trimmed = input.note.trim()
      if (trimmed.length > 1024) {
        throw new ScanValidationError('Invalid scan note')
      }
      if (trimmed) {
        note = trimmed
      }
    } else if (typeof input.note === 'object' && !Array.isArray(input.note)) {
      const serialized = JSON.stringify(input.note)
      if (serialized.length > 1024) {
        throw new ScanValidationError('Invalid scan note')
      }
      note = serialized
    } else {
      throw new ScanValidationError('Invalid scan note')
    }
  }

  return {
    studentId,
    eventId,
    sessionType,
    scanTime,
    clientScanId,
    orgId,
    scannedBy,
    note,
  }
}

export interface ScanRpcResult {
  client_scan_id?: string
  status?: string
  student_name?: string
  section?: string
  session_type?: string
  attendance_status?: string
}
