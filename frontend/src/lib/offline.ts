import type { SupabaseClient } from '@supabase/supabase-js'
import { manilaDate } from './attendanceDate'

export type ScanStatus = 'queued' | 'retryable' | 'needs_review' | 'rejected'
interface Capture {
  manual_reason?: string
  identity_confirmed?: boolean
  student_id: string
  event_id: string
  session_type: string
  scan_time: string
  scanned_by: number
  org_id: number
  auth_user_id: string
}
export interface PendingScan extends Capture {
  id: string
  queued_at: string
  status: ScanStatus
  error_message?: string
  attempts: number
}

const DB_NAME = `digits-offline:${import.meta.env.VITE_SUPABASE_URL}`
const STORE = 'pending_scans'
const RECOVERED = 'recovered_ids'

// The original database predates project scoping and authenticated capture IDs.
const project = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, '')
export const crossProject = project === 'https://wtipcfahcisbbifqtowl.supabase.co'
export const legacyProject = crossProject || project === 'https://fhlnfuypgylfabfjjjmz.supabase.co'
export type LegacyScan = Omit<PendingScan, 'auth_user_id' | 'status'>

export async function readLegacyScans(org: number): Promise<LegacyScan[]> {
  const legacy = await new Promise<LegacyScan[]>((resolve, reject) => {
    const request = indexedDB.open('digits-offline')
    request.onupgradeneeded = () => {
      // Don't create an empty legacy database on new devices.
      reqTransactionAbort(request.transaction)
      resolve([])
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        const transaction = db.transaction(STORE, 'readonly')
        const rows = transaction.objectStore(STORE).getAll()
        transaction.onabort = () => reject(transaction.error)
        transaction.oncomplete = () => {
          const all: unknown[] = Array.isArray(rows.result) ? rows.result : []
          resolve(
            all.filter((item): item is LegacyScan => {
              if (!item || typeof item !== 'object') { return false }
              const status = 'status' in item ? item.status : undefined
              return 'org_id' in item && item.org_id === org && status !== 'synced' && status !== 'duplicate'
            }),
          )
        }
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
  if (!legacy.length) {return []}
  const recovered = new Set(await tx('readonly', s => s.transaction.objectStore(RECOVERED).getAllKeys(), true))
  return legacy.filter(row => !recovered.has(row.id))
}

function reqTransactionAbort(transaction: IDBTransaction | null): void {
  if (transaction) {
    transaction.abort()
  }
}

function owner(user: number | null, org: number | null, uid: string | null) {
  if (!user || !org || !uid || user < 1 || org < 1) {throw Error('Sign in with an active officer profile first.')}
  return [org, user, uid]
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 5)
    let blocked = false
    req.onblocked = () => {
      blocked = true
      reject(Error('Close other scanner tabs and reload to upgrade offline storage.'))
    }
    req.onupgradeneeded = event => {
      const db = req.result
      db.createObjectStore(RECOVERED)
      if (event.oldVersion >= 4) {return}
      const store = db.objectStoreNames.contains(STORE) && req.transaction
        ? req.transaction.objectStore(STORE) : db.createObjectStore(STORE, { keyPath: 'id' })
      if (store.indexNames.contains('scan_key')) {store.deleteIndex('scan_key')}
      store.createIndex('scan_key', 'scan_key', { unique: true })
      store.createIndex('owner', ['org_id', 'scanned_by', 'auth_user_id'])
      // Preserve older captures for supervised recovery. Never infer a missing
      // Auth identity from the session that happens to upgrade this database.
      const cursor = store.openCursor()
      cursor.onsuccess = () => {
        const row = cursor.result
        if (!row) {return}
        const value: unknown = row.value
        if (
          value && typeof value === 'object' &&
          (!('auth_user_id' in value) || !value.auth_user_id ||
            !('scanned_by' in value) || !value.scanned_by ||
            !('org_id' in value) || !value.org_id)
        ) {
          row.update({ ...value, status: 'needs_review', error_message: 'Original ownership unverified' })
        }
        row.continue()
      }
    }
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => db.close()
      if (blocked) {db.close()}
      else {resolve(db)}
    }
    req.onerror = () => reject(req.error)
  })
}

// A request can succeed and still be rolled back by the transaction.
async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>, recovery = false) {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(recovery ? [STORE, RECOVERED] : STORE, mode, { durability: 'strict' })
      t.onabort = () => reject(t.error ?? Error('Offline storage transaction aborted'))
      const request = run(t.objectStore(STORE))
      t.oncomplete = () => resolve(request.result)
    })
  } finally {
    db.close()
  }
}

function isPendingScan(value: unknown): value is PendingScan {
  return Boolean(
    value && typeof value === 'object' &&
    'id' in value && typeof value.id === 'string' &&
    'org_id' in value && typeof value.org_id === 'number' &&
    'scanned_by' in value && typeof value.scanned_by === 'number' &&
    'auth_user_id' in value && typeof value.auth_user_id === 'string' &&
    'attempts' in value && typeof value.attempts === 'number',
  )
}

export async function listPendingScans(user: number | null, org: number | null, uid: string | null): Promise<PendingScan[]> {
  const key = owner(user, org, uid)
  const rows: unknown = await tx('readonly', (s) => s.index('owner').getAll(key))
  return Array.isArray(rows) ? rows.filter(isPendingScan) : []
}

function captureKey(scan: Capture) {
  return [...owner(scan.scanned_by, scan.org_id, scan.auth_user_id), scan.student_id,
    scan.event_id, scan.session_type, manilaDate(new Date(scan.scan_time))]
}

export async function recoverLegacyScan(client: SupabaseClient, row: LegacyScan, org: number, officerStudentId?: string) {
  if (row.org_id !== org || !row.scanned_by || !row.id || !row.student_id || !row.event_id || !row.session_type ||
    !/(?:Z|[+-]\d\d:\d\d)$/.test(row.scan_time)) {throw Error('Incomplete original capture. Keep for manual review.')}
  const admin = await client.rpc('current_is_admin')
  if (admin.error || admin.data !== true) {throw Error('Administrator verification required.')}
  if (crossProject && !officerStudentId?.trim()) {throw Error('Verify the original officer’s student ID first.')}
  const query = client.from('users').select('id,auth_user_id').eq('org_id', org).eq('is_active', 1)
  const { data, error } = await (officerStudentId
    ? query.eq('student_id', officerStudentId.trim())
    : query.eq('id', row.scanned_by)
  ).single<{ id: number; auth_user_id: string | null }>()
  if (error || !data?.auth_user_id) {throw Error('Cannot verify the original officer. Keep for manual review.')}
  const capture: PendingScan = {
    id: row.id, student_id: row.student_id, event_id: row.event_id, session_type: row.session_type,
    org_id: org, scanned_by: data.id, auth_user_id: data.auth_user_id,
    scan_time: row.scan_time, queued_at: row.queued_at ?? row.scan_time, attempts: row.attempts ?? 0, status: 'queued',
  }
  const scan_key = captureKey(capture)
  // Record the import atomically so a second tab or a later sync cannot import it twice.
  await tx('readwrite', s => {
    s.transaction.objectStore(RECOVERED).add(true, row.id)
    return s.add({ ...capture, scan_key })
  }, true)
  return capture.scanned_by
}

export async function enqueueScan(scan: Capture) {
  const key = captureKey(scan)
  // The lookup and insert share a serialized readwrite transaction across tabs.
  const row = { ...scan, id: crypto.randomUUID(), scan_key: key,
    queued_at: new Date().toISOString(), status: 'queued' as const, attempts: 0 }
  const existing = await tx('readwrite', s => {
    const lookup = s.index('scan_key').getKey(key)
    lookup.onsuccess = () => {
      if (lookup.result === undefined) {s.add(row)}
    }
    return lookup
  })
  return existing === undefined ? { duplicate: false as const, row } : { duplicate: true as const, id: String(existing) }
}

export async function removePendingScan(scan: PendingScan) {
  await tx('readwrite', (s) => {
    const req = s.get(scan.id)
    req.onsuccess = () => {
      const row: unknown = req.result
      if (!isPendingScan(row) || row.org_id !== scan.org_id || row.scanned_by !== scan.scanned_by || row.auth_user_id !== scan.auth_user_id) { return }
      s.delete(scan.id)
    }
    return req
  })
}
export async function retainPendingScan(scan: PendingScan, status: ScanStatus, message?: string) {
  await tx('readwrite', (s) => {
    const req = s.get(scan.id)
    req.onsuccess = () => {
      const row: unknown = req.result
      if (!isPendingScan(row) || row.org_id !== scan.org_id || row.scanned_by !== scan.scanned_by || row.auth_user_id !== scan.auth_user_id) { return }
      if (row.status !== 'rejected' || status === 'rejected') {
        // Keep rejected evidence, but allow a corrected capture with a new timestamp.
        s.put({
          ...row,
          ...(status === 'rejected' ? { scan_key: undefined } : null),
          status,
          attempts: row.attempts + 1,
          error_message: message,
        })
      }
    }
    return req
  })
}

export function onNetworkChange(cb: (online: boolean) => void): () => void {
  const online = () => cb(true)
  const offline = () => cb(false)
  window.addEventListener('online', online)
  window.addEventListener('offline', offline)
  return () => {
    window.removeEventListener('online', online)
    window.removeEventListener('offline', offline)
  }
}
