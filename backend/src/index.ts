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
  serviceRestVoid,
  SupabaseError,
} from './lib/supabase'
import { parseScanRequest, ScanValidationError } from './lib/scan'
import type { ScanRequest, ScanRpcResult } from './lib/scan'

const MAX_BATCH_SIZE = 200
const MAX_BODY_BYTES = 256 * 1024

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
  let parsed: T
  try {
    parsed = await c.req.json<T>()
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
async function nextAdminLogin(env: AppEnv['Bindings']): Promise<string> {
  const rows = await serviceRest<{ student_id?: string }[]>(
    env,
    '/rest/v1/users?student_id=like.ADMIN*&select=student_id',
  )
  let max = 0
  for (const row of rows) {
    const match = /^ADMIN(\d+)$/i.exec(row.student_id ?? '')
    if (match) {
      max = Math.max(max, Number(match[1]))
    }
  }
  return `ADMIN${String(Math.max(max + 1, 1)).padStart(3, '0')}`
}

async function performScan(
  env: AppEnv['Bindings'],
  token: string,
  input: ScanRequest,
): Promise<ScanRpcResult> {
  const parsed = parseScanRequest(input)
  return rpc<ScanRpcResult>(env, token, 'record_scan', {
    p_student_id: parsed.studentId,
    p_event_id: parsed.eventId,
    p_session_type: parsed.sessionType,
    p_scan_time: parsed.scanTime ?? null,
  })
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
        'POST /api/scan-qr',
        'POST /api/scan-qr/batch',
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

  // Staging-only finance ledger journal proxy.
  app.post('/api/finance', requireUser, async (c) => {
    c.header('Cache-Control', 'private, no-store')
    if (c.env.SUPABASE_URL.replace(/\/$/, '') !== 'https://dvnsnsfcltfoysfslxnu.supabase.co') {
      throw new HTTPException(404, { message: 'Finance testing is staging only.' })
    }
    const input = await readJsonBody<FinanceBody>(c)
    if (!input || !Number.isSafeInteger(input.org)) {
      throw new HTTPException(400, { message: 'Organization required' })
    }
    const request = str(input.request)
    const journal = (entries: Book['log'] | null) =>
      serviceRest<Book & { actor: string }>(c.env, '/rest/v1/rpc/finance_journal', {
        method: 'POST',
        body: JSON.stringify({
          p_auth: c.get('authUser').id,
          p_org: input.org,
          p_request: request || null,
          p_version: str(input.revision),
          p_entries: entries,
        }),
      })
    const book = await journal(null)
    const { actor } = book
    const { commands } = input
    if (!commands) {
      return c.json(project(book, actor))
    }
    if (!Array.isArray(commands) || !commands.length || commands.length > MAX_BATCH_SIZE || !request) {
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
    const saved = await journal(book.log.slice(start))
    return c.json(project(saved, saved.actor))
  })

  // Single scan: mirrors the legacy POST /api/scan-qr shape, but writes through
  // the audited `record_scan` SECURITY DEFINER RPC so the two-lane freeze holds.
  app.post('/api/scan-qr', requireUser, async (c) => {
    const body = await readJsonBody<ScanRequest>(c)
    if (!body) {
      throw new HTTPException(400, { message: 'JSON body required' })
    }

    try {
      const result = await performScan(c.env, c.get('token'), body)
      return c.json({
        success: true,
        message: `${result.student_name ?? 'Student'} recorded: ${result.session_type ?? 'scan'}`,
        status: result.attendance_status ?? 'Present',
        student_name: result.student_name,
        section: result.section,
      })
    } catch (error) {
      if (error instanceof ScanValidationError) {
        return c.json({ error: error.message }, 400)
      }
      if (error instanceof SupabaseError) {
        const duplicate = /already scanned/i.test(error.message)
        return c.json({ error: error.message, already_scanned: duplicate }, duplicate ? 409 : 400)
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
    if (scans.length > MAX_BATCH_SIZE) {
      return c.json({ error: `At most ${MAX_BATCH_SIZE} scans per batch` }, 400)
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

      let studentId: string
      try {
        studentId = parseScanRequest(scan).studentId
      } catch (error) {
        failed += 1
        errors.push(error instanceof Error ? error.message : 'invalid scan')
        continue
      }

      try {
        await performScan(c.env, c.get('token'), scan)
        syncedIndexes.push(index)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'scan failed'
        if (error instanceof SupabaseError && /already scanned/i.test(message)) {
          alreadyScannedIndexes.push(index)
        } else {
          failed += 1
        }
        errors.push(`${studentId}: ${message}`)
      }
    }

    return c.json({
      success: true,
      synced: syncedIndexes.length,
      failed,
      synced_indexes: syncedIndexes,
      already_scanned_indexes: alreadyScannedIndexes,
      errors: errors.slice(0, 5),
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
      rows = await serviceRest(c.env, `/rest/v1/users?id=eq.${id}&select=auth_user_id,student_id`)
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
        return c.json({ error: error.message }, 400)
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
    if (password.length < 6) {
      return c.json({ error: 'Password must be at least 6 characters' }, 400)
    }

    const orgs = await serviceRest<{ id: number }[]>(
      c.env,
      `/rest/v1/organizations?id=eq.${orgId}&select=id`,
    )
    if (!orgs[0]) {
      return c.json({ error: 'Organization not found' }, 404)
    }

    const studentId = await nextAdminLogin(c.env)
    const email = (str(body.email) || `${studentId.toLowerCase()}@digits.edu.ph`).toLowerCase()

    let authUserId: string
    try {
      authUserId = await createAuthUser(c.env, { email, password })
    } catch (error) {
      if (error instanceof SupabaseError) {
        return c.json({ error: `Auth creation failed: ${error.message}` }, 400)
      }
      throw error
    }

    try {
      const rows = await serviceRest<{ id: number }[]>(c.env, '/rest/v1/users', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          student_id: studentId,
          last_name: lastName,
          first_name: firstName,
          middle_initial: middleInitial || null,
          section: 'N/A',
          year_level: 'N/A',
          gender: 'N/A',
          email,
          is_verified: 1,
          is_active: 1,
          is_admin: 1,
          auth_user_id: authUserId,
          org_id: orgId,
        }),
      })

      const userId = rows[0]?.id
      if (!userId) {
        throw new SupabaseError('User insert returned no id', 502)
      }

      // The users AFTER INSERT trigger creates the membership from is_admin;
      // upsert here so a pre-existing membership is promoted safely.
      await serviceRestVoid(c.env, '/rest/v1/memberships?on_conflict=user_id,org_id', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          user_id: userId,
          org_id: orgId,
          is_admin: true,
          status: 'active',
        }),
      })

      return c.json({ ok: true, student_id: studentId, user_id: userId, email })
    } catch (error) {
      // Roll back the Auth identity so a failed profile insert cannot orphan it.
      await deleteAuthUser(c.env, authUserId)
      if (error instanceof SupabaseError) {
        return c.json({ error: `Profile creation failed: ${error.message}` }, 400)
      }
      throw error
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
