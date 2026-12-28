import type { AuthUser, Env } from '../env'

export class SupabaseError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'SupabaseError'
    this.status = status
    this.code = code
  }
}

function baseUrl(env: Env): string {
  return env.SUPABASE_URL.replace(/\/+$/, '')
}

async function readError(response: Response): Promise<{ message: string; code?: string }> {
  try {
    const data = await response.json<Record<string, unknown>>()
    const message =
      data.message ?? data.msg ?? data.error_description ?? data.error ?? data.hint
    const code = typeof data.code === 'string' ? data.code : undefined
    if (message) {
      return { message: String(message), code }
    }
    if (code) {
      return { message: response.statusText || `HTTP ${response.status}`, code }
    }
  } catch {
    // Fall through to the status text.
  }
  return { message: response.statusText || `HTTP ${response.status}` }
}

/** Call a PostgREST RPC with the caller's JWT so RLS and SECURITY DEFINER checks apply. */
export async function rpc<T>(
  env: Env,
  token: string,
  fn: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const response = await fetch(`${baseUrl(env)}/rest/v1/rpc/${encodeURIComponent(fn)}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(args),
  })

  if (!response.ok) {
    const err = await readError(response)
    throw new SupabaseError(err.message, response.status, err.code)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** PostgREST request executed with the caller's JWT so RLS applies. */
export async function userRest<T>(
  env: Env,
  token: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('apikey', env.SUPABASE_ANON_KEY)
  headers.set('Authorization', `Bearer ${token}`)
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json')
  }
  const response = await fetch(`${baseUrl(env)}${path}`, {
    ...init,
    headers,
  })

  if (!response.ok) {
    const err = await readError(response)
    throw new SupabaseError(err.message, response.status, err.code)
  }
  return await response.json<T>()
}

/** Resolve the Supabase Auth user behind a bearer token (null when invalid/expired). */
export async function getAuthUser(env: Env, token: string): Promise<AuthUser | null> {
  const response = await fetch(`${baseUrl(env)}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  })
  if (!response.ok) return null

  const data = (await response.json()) as { id?: string; email?: string }
  if (!data.id) return null
  return { id: data.id, email: data.email }
}

// Supabase's new secret keys are API keys, not bearer JWTs.
function serviceHeaders(env: Env): Record<string, string> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('Missing Worker Supabase secret')
  return key.startsWith('sb_secret_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }
}

/** Service-role PostgREST request. Never expose the response of this helper directly. */
export async function serviceRest<T>(
  env: Env,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${baseUrl(env)}${path}`, {
    ...init,
    headers: {
      ...serviceHeaders(env),
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  })

  if (!response.ok) {
    const err = await readError(response)
    throw new SupabaseError(err.message, response.status, err.code)
  }
  if (response.status === 204) return undefined as T

  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/** Delete a Supabase Auth identity with the service-role key. */
export async function deleteAuthUser(env: Env, authUserId: string): Promise<boolean> {
  const response = await fetch(
    `${baseUrl(env)}/auth/v1/admin/users/${encodeURIComponent(authUserId)}`,
    {
      method: 'DELETE',
      headers: serviceHeaders(env),
    },
  )
  return response.ok || response.status === 404
}

/** Admin-tier check evaluated by the database against the caller's JWT. */
export async function isAdmin(env: Env, token: string): Promise<boolean> {
  try {
    return (await rpc<boolean>(env, token, 'current_is_admin', {})) === true
  } catch {
    return false
  }
}

/** Platform super-admin check evaluated by the database against the caller's JWT. */
export async function isSuperAdmin(env: Env, token: string): Promise<boolean> {
  try {
    return (await rpc<boolean>(env, token, 'current_is_super_admin', {})) === true
  } catch {
    return false
  }
}

/**
 * Create a Supabase Auth identity with the service-role key. Used to provision
 * org admins (professors/officers) who have no student ID and cannot sign up
 * through the public registration flow.
 */
export async function createAuthUser(
  env: Env,
  input: { email: string; password: string; emailConfirm?: boolean },
): Promise<string> {
  const response = await fetch(`${baseUrl(env)}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      ...serviceHeaders(env),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      password: input.password,
      email_confirm: input.emailConfirm ?? true,
    }),
  })

  if (!response.ok) {
    const err = await readError(response)
    throw new SupabaseError(err.message, response.status, err.code)
  }

  const data = (await response.json()) as { id?: string; user?: { id?: string } }
  const id = data.id ?? data.user?.id
  if (!id) throw new SupabaseError('Auth user creation returned no id', 502)
  return id
}
