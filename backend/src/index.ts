import { Hono } from 'hono'
import type { Context, MiddlewareHandler } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { post, project } from '../../shared/ledger'
import type { Book, Command } from '../../shared/ledger'

import type { AppEnv } from './env'
import { buildAssetLinks } from './lib/assetlinks'
import { getBearerToken, isAllowedOrigin, parseOrigins } from './lib/http'
import {
  createAuthUser,
  deleteAuthUser,
  getAuthUser,
  isAdmin,
  isSuperAdmin,
  rpc,
  rpcVoid,
  serviceRest,
  SupabaseError,
  userRest,
} from './lib/supabase'
import { parseScanRequest, ScanValidationError } from './lib/scan'
import type { ParsedScan, ScanRequest, ScanRpcResult } from './lib/scan'
import { verifySupabaseJwt } from './lib/jwks'
import {
  canInvalidateOrgFeed,
  getOrgFeed,
  invalidateOrgFeed,
  resolveActiveOrg,
} from './lib/orgFeedCache'

export { OrgFeedFill } from './orgFeedFill'

const MAX_FINANCE_BATCH_SIZE = 200
// Cloudflare Workers free tier enforces 50 subrequests per invocation;
// requireUser uses 1 (/auth/v1/user), leaving safe headroom for 45 scan RPCs.
export const MAX_SCAN_BATCH_SIZE = 45
const MAX_BODY_BYTES = 256 * 1024
const MAX_BATCH_ERRORS = 20
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const STAGING_SUPABASE_URL = 'https://dvnsnsfcltfoysfslxnu.supabase.co'
const TEXT_ENCODER = new TextEncoder()

interface FinanceBody {
  org?: unknown
  request?: unknown
  revision?: unknown
  commands?: unknown
}

interface BatchScanBody {
  scans?: unknown
}

interface CreateOrgAdminBody {
  request?: unknown
  first_name?: unknown
  last_name?: unknown
  middle_initial?: unknown
  password?: unknown
  email?: unknown
}

const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getBearerToken(c.req.header('authorization'))
  if (!token) {
    throw new HTTPException(401, { message: 'Missing bearer token' })
  }

  const authUser = await getAuthUser(c.env, token)
  if (!authUser) {
    throw new HTTPException(401, { message: 'Invalid or expired session' })
  }

  c.set('token', token)
  c.set('authUser', authUser)
  await next()
}

function isPlainObject(value: unknown): value is object {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

async function readJsonBody<T extends object>(c: Context<AppEnv>): Promise<T | null> {
  const length = Number(c.req.header('content-length') ?? 0)
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    throw new HTTPException(413, { message: 'Request body too large' })
  }
  const raw = await c.req.text()
  if (TEXT_ENCODER.encode(raw).byteLength > MAX_BODY_BYTES) {
    throw new HTTPException(413, { message: "Request body too large" })
  }
  let parsed: T
  try {
    parsed = await new Response(raw).json<T>()
  } catch {
    throw new HTTPException(400, { message: 'JSON body required' })
  }
  return isPlainObject(parsed) ? parsed : null
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function expectOptionalString(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined
  }
  if (typeof value !== 'string') {
    throw new Error('Invalid transaction fields.')
  }
  return value
}

function toCommand(raw: unknown): Command {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid command')
  }
  const command: Command = { action: 'action' in raw ? str(raw.action) : '' }
  if ('student' in raw) {
    command.student = expectOptionalString(raw.student)
  }
  if ('debt' in raw) {
    command.debt = expectOptionalString(raw.debt)
  }
  if ('note' in raw) {
    command.note = expectOptionalString(raw.note)
  }
  if ('ref' in raw) {
    command.ref = expectOptionalString(raw.ref)
  }
  if ('parent' in raw) {
    command.parent = expectOptionalString(raw.parent)
  }
  if ('period' in raw) {
    command.period = expectOptionalString(raw.period)
  }
  if ('target' in raw) {
    command.target = expectOptionalString(raw.target)
  }
  if ('proof' in raw) {
    command.proof = expectOptionalString(raw.proof)
  }
  if ('cents' in raw && raw.cents !== undefined) {
    if (typeof raw.cents !== 'number') {
      throw new Error('Invalid transaction fields.')
    }
    command.cents = raw.cents
  }
  return command
}

function toScanRequest(raw: unknown): ScanRequest | null {
  if (!isPlainObject(raw)) {
    return null
  }
  return {
    qr_data: 'qr_data' in raw ? raw.qr_data : undefined,
    event_id: 'event_id' in raw ? raw.event_id : undefined,
    session_type: 'session_type' in raw ? raw.session_type : undefined,
    scan_time: 'scan_time' in raw ? raw.scan_time : undefined,
  }
}

/** Next free ADMINnnn login id (ADMIN001 is the seeded DIGITS admin). */
function mapFinanceError(error: SupabaseError): { status: 400 | 403 | 409; message: string } {
  if (/ledger changed/i.test(error.message)) {
    return { status: 409, message: 'Records changed. Refresh before submitting.' }
  }
  if (
    /pending attendance review|duplicate request id/i.test(error.message) ||
    error.code === '23505'
  ) {
    return { status: 409, message: error.message }
  }
  if (
    error.status === 403 ||
    error.code === 'PGRST116' ||
    /no rows|not found|membership|permission/i.test(error.message)
  ) {
    return { status: 403, message: 'Active organization membership required.' }
  }
  return { status: 400, message: error.message }
}

async function performScan(
  env: AppEnv['Bindings'],
  token: string,
  parsed: ParsedScan,
): Promise<ScanRpcResult> {
  const args = {
    p_student_id: parsed.studentId,
    p_event_id: parsed.eventId,
    p_session_type: parsed.sessionType,
    p_scan_time: parsed.scanTime ?? null,
    p_client_scan_id: parsed.clientScanId,
    p_org_id: parsed.orgId,
    p_scanned_by: parsed.scannedBy,
    p_note: parsed.note,
  }
  return rpc<ScanRpcResult>(env, token, 'record_scan', args)
}

export function createApp() {
  const app = new Hono<AppEnv>()

  app.use('*', async (c, next) => {
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('X-Frame-Options', 'DENY')
    c.header('Referrer-Policy', 'no-referrer')
    await next()
  })

  app.use(
    '/api/*',
    cors({
      origin: (origin, c: Context<AppEnv>) =>
        isAllowedOrigin(origin, parseOrigins(c.env.ALLOWED_ORIGINS)) ? origin : null,
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type', 'apikey'],
      maxAge: 86_400,
    }),
  )

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store')
    await next()
  })

  app.get('/', (c) =>
    c.json({
      service: 'atenza-api',
      version: '0.1.0',
      endpoints: [
        'GET /health',
        'GET /.well-known/assetlinks.json',
        'GET /api/me',
        'GET /api/org-feed',
        'POST /api/org-feed/invalidate',
        'POST /api/scan-qr',
        'POST /api/scan-qr/batch',
        'POST /api/finance',
        'POST /api/admin/users/:id/delete',
        'POST /api/super-admin/orgs/:orgId/admins',
      ],
    }),
  )

  app.get('/health', (c) =>
    c.json({ ok: true, service: 'atenza-api', time: new Date().toISOString() }),
  )

  app.get('/.well-known/assetlinks.json', (c) => {
    c.header('Cache-Control', 'public, max-age=300')
    return c.json(buildAssetLinks(c.env))
  })

  app.get('/api/me', requireUser, async (c) => {
    const user = c.get('authUser')
    const admin = await isAdmin(c.env, c.get('token'))
    return c.json({ user, isAdmin: admin })
  })

  // Shared org display read cache (events + announcements). Always verifies
  // the caller's JWT and active org membership before returning cached data.
  app.get('/api/org-feed', async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = getBearerToken(c.req.header('authorization'))
    if (!token) {
      return c.json({ error: 'Missing bearer token' }, 401)
    }

    const jwtCheck = await verifySupabaseJwt(c.env, token)
    if (jwtCheck.status === 'invalid') {
      return c.json({ error: 'Invalid or expired session' }, 401)
    }
    if (jwtCheck.status === 'fallback' && !(await getAuthUser(c.env, token))) {
      return c.json({ error: 'Invalid or expired session' }, 401)
    }

    let orgId: number | null
    try {
      orgId = await resolveActiveOrg(c.env, token)
    } catch (error) {
      if (error instanceof SupabaseError) {
        return c.json({ error: 'Unable to verify organization access' }, error.status === 401 ? 401 : 502)
      }
      throw error
    }
    if (orgId === null) {
      return c.json({ error: 'Active organization membership required' }, 403)
    }

    try {
      const { payload, cacheStatus } = await getOrgFeed(c.env, token, orgId)
      c.header('X-Org-Feed-Cache', cacheStatus)
      return c.json(payload)
    } catch (error) {
      if (error instanceof SupabaseError) {
        return c.json({ error: 'Unable to load organization feed' }, error.status === 401 ? 401 : 502)
      }
      throw error
    }
  })

  // Advance this organization's feed generation after an authorized change.
  app.post('/api/org-feed/invalidate', requireUser, async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const token = c.get('token')
    const orgId = await resolveActiveOrg(c.env, token)
    if (orgId === null) {
      return c.json({ error: 'Active organization membership required' }, 403)
    }
    if (!(await canInvalidateOrgFeed(c.env, token))) {
      return c.json({ error: 'Officer access required' }, 403)
    }
    try {
      await invalidateOrgFeed(c.env, orgId)
    } catch {
      return c.json({ error: 'Unable to refresh the cached feed' }, 503)
    }
    return c.json({ ok: true, orgId })
  })

  // Staging-only finance ledger journal proxy.
  app.post('/api/finance', requireUser, async (c) => {
    c.header('Cache-Control', 'private, no-store')
    const financeEnabled =
      c.env.FINANCE_ENABLED === 'true' ||
      c.env.SUPABASE_URL.replace(/\/+$/, '') === STAGING_SUPABASE_URL
    if (!financeEnabled) {
      throw new HTTPException(404, { message: 'Finance testing is staging only.' })
    }
    const input = await readJsonBody<FinanceBody>(c)
    if (!input || !Number.isSafeInteger(input.org)) {
      throw new HTTPException(400, { message: 'Organization required' })
    }
    const request = str(input.request)
    const { commands } = input
    if (commands && !UUID_PATTERN.test(request)) {
      return c.json({ error: 'Valid request UUID required' }, 400)
    }
    if (request && !UUID_PATTERN.test(request)) {
      return c.json({ error: 'Valid request UUID required' }, 400)
    }
    const journal = (entries: Book['log'] | null) => serviceRest<Book & { actor: string }>(c.env, '/rest/v1/rpc/finance_journal', {
      method: 'POST',
      body: JSON.stringify({
        p_auth: c.get('authUser').id,
        p_org: input.org,
        p_request: request || null,
        p_version: str(input.revision),
        p_entries: entries,
      }),
    })
    let book: Book & { actor: string }
    try {
      book = await journal(null)
    } catch (error) {
      if (error instanceof SupabaseError) {
        const mapped = mapFinanceError(error)
        return c.json({ error: mapped.message }, mapped.status)
      }
      throw error
    }
    const { actor } = book
    if (!commands) { return c.json(project(book, actor)) }
    if (!Array.isArray(commands) || !commands.length || commands.length > MAX_FINANCE_BATCH_SIZE || !request) {
      throw new HTTPException(400, { message: 'Invalid batch' })
    }
    if (book.log.some((e) => e.id === `${request}:1` && e.actor === actor)) {
      return c.json(project(book, actor))
    }
    if (book.revision !== input.revision) {
      return c.json({ error: 'Records changed. Refresh before submitting.' }, 409)
    }
    const start = book.log.length
    try {
      for (const [index, raw] of commands.entries()) {
        post(book, actor, toCommand(raw), `${request}:${index + 1}`, new Date().toISOString())
      }
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Invalid transaction' }, 400)
    }
    try {
      const saved = await journal(book.log.slice(start))
      return c.json(project(saved, saved.actor))
    } catch (error) {
      if (error instanceof SupabaseError) {
        const mapped = mapFinanceError(error)
        return c.json({ error: mapped.message }, mapped.status)
      }
      throw error
    }
  })

  // Single scan: mirrors the legacy POST /api/scan-qr shape, but writes through
  // the audited `record_scan` SECURITY DEFINER RPC so the two-lane freeze holds.
  app.post('/api/scan-qr', requireUser, async (c) => {
    const body = await readJsonBody<ScanRequest>(c)
    if (!body) {
      throw new HTTPException(400, { message: 'JSON body required' })
    }

    try {
      const parsed = parseScanRequest(body)
      const result = await performScan(c.env, c.get('token'), parsed)
      return c.json({
        success: true,
        message: `${result.student_name ?? 'Student'} recorded: ${result.session_type ?? 'scan'}`,
        status: result.attendance_status ?? 'Present',
        scan_status: result.status,
        client_scan_id: result.client_scan_id,
        student_name: result.student_name,
        section: result.section,
      })
    } catch (error) {
      if (error instanceof ScanValidationError) {
        return c.json({ error: error.message }, 400)
      }
      if (error instanceof SupabaseError) {
        if (error.code === 'AT423') {
          return c.json({ error: error.message, code: error.code }, 423)
        }
        const duplicate = /already scanned/i.test(error.message)
        return c.json(
          { error: error.message, already_scanned: duplicate, code: error.code },
          duplicate ? 409 : 400,
        )
      }
      throw error
    }
  })

  // Offline queue replay. Each item goes through `record_scan` with its original
  // timestamp, so a reconnect never rewrites the true scan moment.
  app.post('/api/scan-qr/batch', requireUser, async (c) => {
    const body = await readJsonBody<BatchScanBody>(c)
    const scans = body?.scans
    if (!Array.isArray(scans) || scans.length === 0) {
      return c.json({ error: 'scans[] required' }, 400)
    }
    if (scans.length > MAX_SCAN_BATCH_SIZE) {
      return c.json(
        { error: `At most ${MAX_SCAN_BATCH_SIZE} scans per batch`, max_batch_size: MAX_SCAN_BATCH_SIZE },
        400,
      )
    }

    const syncedIndexes: number[] = []
    const alreadyScannedIndexes: number[] = []
    const errors: string[] = []
    let failed = 0

    for (const [index, item] of scans.entries()) {
      const scan = toScanRequest(item)
      if (!scan) {
        failed += 1
        errors.push('missing scan payload')
        continue
      }

      let parsed: ParsedScan
      try {
        parsed = parseScanRequest(scan)
      } catch (error) {
        failed += 1
        errors.push(error instanceof Error ? error.message : 'invalid scan')
        continue
      }

      try {
        const result = await performScan(c.env, c.get('token'), parsed)
        if (result.status === 'duplicate') {
          alreadyScannedIndexes.push(index)
        } else {
          syncedIndexes.push(index)
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'scan failed'
        if (error instanceof SupabaseError && /already scanned/i.test(message)) {
          alreadyScannedIndexes.push(index)
        } else {
          failed += 1
        }
        errors.push(`${parsed.studentId}: ${message}`)
      }
    }

    return c.json({
      success: true,
      synced: syncedIndexes.length,
      failed,
      synced_indexes: syncedIndexes,
      already_scanned_indexes: alreadyScannedIndexes,
      errors: errors.slice(0, MAX_BATCH_ERRORS),
    })
  })

  // Delete a member profile and its Supabase Auth identity. This replaces the
  // Flask delete path that silently left orphan Auth users behind.
  app.post('/api/admin/users/:id/delete', requireUser, async (c) => {
    const token = c.get('token')
    if (!(await isAdmin(c.env, token))) {
      return c.json({ error: 'Admin access required' }, 403)
    }

    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: 'Invalid user id' }, 400)
    }

    let rows: { auth_user_id?: string | null; student_id?: string }[]
    try {
      rows = await userRest(
        c.env,
        token,
        `/rest/v1/users?id=eq.${id}&select=auth_user_id,student_id`,
      )
    } catch (error) {
      if (error instanceof SupabaseError) {
        return c.json({ error: `Lookup failed: ${error.message}` }, 502)
      }
      throw error
    }

    const row = rows[0]
    if (!row) {
      return c.json({ error: 'User not found' }, 404)
    }

    try {
      await rpcVoid(c.env, token, 'delete_user_local', { p_user_id: id })
    } catch (error) {
      if (error instanceof SupabaseError) {
        const status = /^user not found$/i.test(error.message) ? 404 : 400
        return c.json({ error: error.message }, status)
      }
      throw error
    }

    const authDeleted = row.auth_user_id
      ? await deleteAuthUser(c.env, row.auth_user_id)
      : true

    return c.json({
      ok: true,
      student_id: row.student_id,
      authDeleted,
      warning:
        row.auth_user_id && !authDeleted
          ? 'Profile deleted, but the Supabase Auth identity could not be removed.'
          : undefined,
    })
  })

  // Provision a brand-new org admin (professor/officer). There is no DB RPC
  // that can mint an Auth identity, so this runs with the service-role key
  // after the caller's super-admin flag is re-checked in the database.
  app.post('/api/super-admin/orgs/:orgId/admins', requireUser, async (c) => {
    const token = c.get('token')
    if (!(await isSuperAdmin(c.env, token))) {
      return c.json({ error: 'Super admin access required' }, 403)
    }

    const orgId = Number(c.req.param('orgId'))
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return c.json({ error: 'Invalid organization id' }, 400)
    }

    const body = await readJsonBody<CreateOrgAdminBody>(c)
    if (!body) {
      throw new HTTPException(400, { message: 'JSON body required' })
    }

    const firstName = str(body.first_name)
    const lastName = str(body.last_name)
    const middleInitial = str(body.middle_initial).slice(0, 1).toUpperCase()
    const password = typeof body.password === 'string' ? body.password : ''

    if (!firstName || !lastName) {
      return c.json({ error: 'First and last name are required' }, 400)
    }
    if (password.length < 8) {
      return c.json({ error: 'Password must be at least 8 characters' }, 400)
    }

    const rawEmail = str(body.email).toLowerCase()
    if (rawEmail && !EMAIL_PATTERN.test(rawEmail)) {
      return c.json({ error: 'Invalid email address' }, 400)
    }

    const request = str(body.request)
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(request)) {
      return c.json({ error: 'A valid request ID is required' }, 400)
    }
    const reserve = () => serviceRest<{student_id:string;email:string;user_id:number|null}>(
      c.env, '/rest/v1/rpc/reserve_org_admin', {
        method:'POST',
        body: JSON.stringify({
          p_auth:c.get('authUser').id, p_org:orgId, p_request:request,
          p_person:{first:firstName,last:lastName,middle:middleInitial,email:rawEmail},
        }),
      })
    try {
      let result = await reserve()
      let guidance = 'Provisioning incomplete. Retry with the same details or cancel the pending request.'
      if (!result.user_id) {
        try {
          await createAuthUser(c.env, {email:result.email,password,adminRequest:request})
        } catch (error) {
          // Auth may have committed before its response was lost. Read the durable outcome.
          if (error instanceof SupabaseError) {
            if (error.code === 'email_exists' || error.code === 'user_already_exists') {
              guidance = 'Email already registered. Cancel the pending request and add the existing account.'
            } else if (error.code === 'weak_password') {
              guidance = 'Choose a stronger password and retry the pending request.'
            } else if (error.status === 429) {
              guidance = 'Too many attempts. Wait a few minutes and retry the pending request.'
            }
          }
        }
        result = await reserve()
      }
      if (result.user_id) { return c.json({ok:true,...result}) }
      return c.json({ error: guidance }, 409)
    } catch {
      return c.json({error:'Cannot confirm provisioning. Refresh and check organization access and pending requests.'},409)
    }
  })

  app.notFound((c) => c.json({ error: 'Not found' }, 404))

  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      return c.json({ error: error.message }, error.status)
    }
    console.error('Unhandled API error', error)
    return c.json({ error: 'Internal server error' }, 500)
  })

  return app
}

const app = createApp()

export default app
