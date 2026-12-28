import type { SupabaseClient } from '@supabase/supabase-js'
import type { PendingScan } from '../../lib/offline'
import { enqueueScan, listPendingScans, removePendingScan, retainPendingScan } from '../../lib/offline'
import type { ScannerIdentity } from '../../lib/scannerIdentity'

type Input = Pick<PendingScan, 'student_id' | 'event_id' | 'session_type' | 'scan_time' | 'manual_reason' | 'identity_confirmed'>
type Receipt = 'synced' | 'duplicate' | 'needs_review' | 'dismissed'
export type Outcome = { status: Receipt; student?: string; mark?: string }
  | { status: 'retryable' | 'rejected'; reason: string }
export type DeliveryResult = Outcome | { status: 'queued' | 'uncertain' }
export type ReplayCounts = Record<Receipt | 'retryable' | 'rejected', number>

export function replaySummary(r: ReplayCounts) {
  return `Synced ${r.synced}, duplicates ${r.duplicate}, retry ${r.retryable}, rejected ${r.rejected}, sent for review ${r.needs_review}, dismissed ${r.dismissed}.`
}

export function retrySummary(student: string, receipt: Outcome) {
  if ('reason' in receipt) {
    return { kind: 'warn' as const, text: `Still held for review: ${receipt.reason}` }
  }
  return {
    kind: receipt.status === 'synced' || receipt.status === 'duplicate' ? 'ok' as const : 'warn' as const,
    text: `${student}: ${receipt.status.replaceAll('_', ' ')}.`,
  }
}

// The module owns delivery policy; offline.ts owns durable browser storage.
const uploads = new Map<string, Promise<Outcome | null>>()
const batches = new Set<string>()

async function record(scan: PendingScan, client: SupabaseClient, paused?: () => boolean): Promise<Outcome | null> {
  let outcome: Outcome = { status: 'retryable', reason: 'Missing server confirmation. Retry sync.' }
  try {
    const { data: { session } } = await client.auth.getSession()
    if (paused?.()) {return null}
    if (!session || session.user.id !== scan.auth_user_id) {throw Error('Sign in as the capturing officer to retry.')}
    const { data, error } = await client.rpc('record_scan', {
      p_student_id: scan.student_id, p_event_id: scan.event_id,
      p_session_type: scan.session_type, p_scan_time: scan.scan_time,
      p_client_scan_id: scan.id, p_org_id: scan.org_id, p_scanned_by: scan.scanned_by,
      ...(scan.manual_reason || scan.identity_confirmed ? { p_note: JSON.stringify({
        manual_reason: scan.manual_reason, identity_confirmed: scan.identity_confirmed === true,
      }) } : null),
    }).setHeader('Authorization', `Bearer ${session.access_token}`)
    if (error) {
      // AT401 requires review; clock skew and unknown errors stay retryable.
      outcome = {
        status: error.code === 'AT401' ? 'rejected' : 'retryable',
        reason: error.code === 'PGRST202' ? 'Server upgrade pending. Retry after migration 021.' : error.message,
      }
    } else if (data?.client_scan_id === scan.id && ['synced','duplicate','needs_review','dismissed'].includes(data.status)) {
      outcome = { status: data.status, student: data.student_name, mark: data.attendance_status }
    }
  } catch (error) {
    outcome = { status: 'retryable', reason: String(error) }
  }
  if ('reason' in outcome) {await retainPendingScan(scan, outcome.status, outcome.reason)}
  else {await removePendingScan(scan)}
  return outcome
}

export function uploadScan(client: SupabaseClient, scan: PendingScan, paused?: () => boolean): Promise<Outcome | null> {
  const key = JSON.stringify([scan.auth_user_id, scan.org_id, scan.scanned_by, scan.id])
  const current = uploads.get(key)
  if (current) {return current}
  const task = record(scan, client, paused).finally(() => uploads.delete(key))
  uploads.set(key, task)
  return task
}

export async function flushPendingScans(client: SupabaseClient, user: number | null, org: number | null, uid: string | null,
  autoSyncPaused?: () => boolean, onResult?: (scan: PendingScan, result: Outcome) => void) {
  const scans = await listPendingScans(user, org, uid)
  const result: ReplayCounts = { synced: 0, duplicate: 0, needs_review: 0, dismissed: 0, retryable: 0, rejected: 0 }
  for (const scan of scans) {
    if (scan.status !== 'queued' && scan.status !== 'retryable') {continue}
    if (autoSyncPaused?.()) {break}
    const outcome = await uploadScan(client, scan, autoSyncPaused)
    if (!outcome) {break}
    result[outcome.status]++
    onResult?.(scan, outcome)
  }
  return result
}

async function coordinateReplay(scope: string, run: () => ReturnType<typeof flushPendingScans>) {
  if (batches.has(scope)) {return}
  batches.add(scope)
  try {
    const locks = globalThis.navigator?.locks
    return await (locks ? locks.request(`atenza:sync:${import.meta.env.VITE_SUPABASE_URL}:${scope}`, run) : run())
  } finally {
    batches.delete(scope)
  }
}

export function attendanceQueue(client: SupabaseClient, owner: ScannerIdentity, options: {
  blocked: () => boolean
  paused: () => boolean
  changed: () => void
  result: (id: string, outcome: DeliveryResult) => void
}) {
  const { id: officer, org_id: org, auth_user_id: uid } = owner
  const autoPaused = () => options.blocked() || options.paused()

  async function capture(input: Input, saved: (id: string, status: 'alreadyQueued' | 'queued' | 'sending') => void) {
    const entry = await enqueueScan({ ...input, scanned_by: officer, org_id: org, auth_user_id: uid })
    options.changed()
    if (entry.duplicate) {
      saved(entry.id, 'alreadyQueued')
      return
    }
    const { row } = entry
    if (autoPaused()) {
      saved(row.id, 'queued')
      return
    }
    saved(row.id, 'sending')
    // Capture completes at local commit. Slow delivery must not extend the camera cooldown.
    void uploadScan(client, row, autoPaused).then(
      outcome => options.result(row.id, outcome ?? { status: 'queued' }),
      () => options.result(row.id, { status: 'uncertain' }),
    ).finally(options.changed)
  }

  async function retry(row: PendingScan) {
    if (options.blocked() || row.status !== 'rejected' || row.scanned_by !== officer ||
        row.org_id !== org || row.auth_user_id !== uid) {
      throw Error('Reconnect as the capturing officer to retry this scan.')
    }
    try {
      return await uploadScan(client, row, options.blocked)
    } finally {
      options.changed()
    }
  }

  async function replay(manual: boolean, started: () => void) {
    const stop = manual ? options.blocked : autoPaused
    if (stop()) {return}
    return coordinateReplay(`${uid}:${org}:${officer}`, async () => {
      started()
      try {
        return await flushPendingScans(client, officer, org, uid, stop, (row, outcome) => options.result(row.id, outcome))
      } finally {
        options.changed()
      }
    })
  }
  return { capture, retry, replay }
}
