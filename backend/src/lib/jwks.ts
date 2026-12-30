import type { AuthUser, Env } from '../env'
import { coordinatedFill } from './coordinatedFill'

const JWKS_TTL_SECONDS = 3600
export const JWKS_KV_KEY = 'jwks:v1'
export const FORCED_REFRESH_COOLDOWN_MS = 60_000
const NBF_CLOCK_SKEW_SECONDS = 30
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TEXT_DECODER = new TextDecoder()

interface JwkEntry extends JsonWebKey {
  kid?: string
  use?: string
  alg?: string
}

interface JwksResponse {
  keys?: JwkEntry[]
}

interface CachedJwks {
  keys: JwkEntry[]
  expires: number
  lastForcedRefresh: number
}

export type JwtCheckResult =
  | { status: 'verified'; user: AuthUser }
  | { status: 'fallback' }
  | { status: 'invalid' }

const jwksCache = new Map<string, CachedJwks>()
const inFlightJwks = new Map<string, Promise<JwkEntry[] | null>>()

export function resetJwksCacheForTests(): void {
  jwksCache.clear()
  inFlightJwks.clear()
}

function supabaseBase(env: Env): string {
  return env.SUPABASE_URL.replace(/\/+$/, '')
}

function decodeBase64Url(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) {
    return null
  }
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (input.length % 4)) % 4)
  try {
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  } catch {
    return null
  }
}

function parseJsonObject(bytes: Uint8Array | null): object | null {
  if (!bytes) {
    return null
  }
  try {
    const value: unknown = JSON.parse(TEXT_DECODER.decode(bytes))
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

interface ParsedJwtHeader {
  alg: unknown
  kid: unknown
}

interface ParsedJwtPayload {
  sub: unknown
  iss: unknown
  aud: unknown
  exp: unknown
  nbf: unknown
  email: unknown
}

function parseHeader(bytes: Uint8Array | null): ParsedJwtHeader | null {
  const obj = parseJsonObject(bytes)
  if (!obj) {
    return null
  }
  return {
    alg: 'alg' in obj ? obj.alg : undefined,
    kid: 'kid' in obj ? obj.kid : undefined,
  }
}

function parsePayload(bytes: Uint8Array | null): ParsedJwtPayload | null {
  const obj = parseJsonObject(bytes)
  if (!obj) {
    return null
  }
  return {
    sub: 'sub' in obj ? obj.sub : undefined,
    iss: 'iss' in obj ? obj.iss : undefined,
    aud: 'aud' in obj ? obj.aud : undefined,
    exp: 'exp' in obj ? obj.exp : undefined,
    nbf: 'nbf' in obj ? obj.nbf : undefined,
    email: 'email' in obj ? obj.email : undefined,
  }
}

function hasAuthenticatedAudience(aud: unknown): boolean {
  if (aud === 'authenticated') {
    return true
  }
  return Array.isArray(aud) && aud.includes('authenticated')
}

async function fetchJwksFromSupabase(baseUrl: string): Promise<JwkEntry[] | null> {
  try {
    const response = await fetch(`${baseUrl}/auth/v1/.well-known/jwks.json`, {
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) {
      return null
    }
    const data = await response.json<JwksResponse>()
    if (!Array.isArray(data.keys)) {
      return null
    }
    return data.keys.filter((key) => key !== null && typeof key === 'object' && key.use !== 'enc')
  } catch {
    return null
  }
}

export async function refreshSigningKeys(env: Env): Promise<JwkEntry[] | null> {
  const keys = await fetchJwksFromSupabase(supabaseBase(env))
  if (env.ORG_FEED_CACHE && keys?.length) {
    try {
      await env.ORG_FEED_CACHE.put(JWKS_KV_KEY, JSON.stringify({ keys }), {
        expirationTtl: JWKS_TTL_SECONDS,
      })
    } catch {
      // KV write failures must not break read traffic.
    }
  }
  return keys
}

async function loadJwks(env: Env, options?: { force?: boolean; nowMs?: number }): Promise<JwkEntry[] | null> {
  const baseUrl = supabaseBase(env)
  const nowMs = options?.nowMs ?? Date.now()
  const existing = jwksCache.get(baseUrl)

  if (!options?.force && existing && existing.expires > nowMs) {
    return existing.keys
  }
  if (options?.force && existing && nowMs - existing.lastForcedRefresh < FORCED_REFRESH_COOLDOWN_MS) {
    return existing.keys
  }

  const flightKey = `${baseUrl}::${options?.force ? 'force' : 'normal'}`
  const existingFlight = inFlightJwks.get(flightKey)
  if (existingFlight) {
    return existingFlight
  }

  const work = (async (): Promise<JwkEntry[] | null> => {
    if (!options?.force && env.ORG_FEED_CACHE) {
      try {
        const cached = await env.ORG_FEED_CACHE.get<JwksResponse>(JWKS_KV_KEY, 'json')
        if (cached && Array.isArray(cached.keys) && cached.keys.length > 0) {
          const keys = cached.keys.filter((key) => key !== null && typeof key === 'object' && key.use !== 'enc')
          jwksCache.set(baseUrl, {
            keys,
            expires: nowMs + JWKS_TTL_SECONDS * 1000,
            lastForcedRefresh: existing?.lastForcedRefresh ?? 0,
          })
          return keys
        }
      } catch {
        // Fall through to Supabase JWKS endpoint.
      }
    }

    const response = await coordinatedFill(env, JWKS_KV_KEY, options?.force ? { 'Cache-Control': 'no-cache' } : undefined)
    const fresh = response
      ? (response.ok ? await response.json<JwkEntry[]>() : null)
      : await refreshSigningKeys(env)
    if (!fresh) {
      return options?.force ? (existing?.keys ?? null) : null
    }
    jwksCache.set(baseUrl, {
      keys: fresh,
      expires: nowMs + JWKS_TTL_SECONDS * 1000,
      lastForcedRefresh: options?.force ? nowMs : (existing?.lastForcedRefresh ?? 0),
    })
    return fresh
  })().finally(() => {
    inFlightJwks.delete(flightKey)
  })

  inFlightJwks.set(flightKey, work)
  return work
}

function findSigningKey(keys: JwkEntry[], alg: 'ES256' | 'RS256', kid: string | undefined): JwkEntry | null {
  const compatible = keys.filter((key) => {
    if (key.use === 'enc') {
      return false
    }
    if (key.alg && key.alg !== alg) {
      return false
    }
    return alg === 'ES256' ? key.kty === 'EC' && key.crv === 'P-256' : key.kty === 'RSA'
  })

  if (kid) {
    return compatible.find((key) => key.kid === kid) ?? null
  }
  return compatible.length === 1 ? (compatible[0] ?? null) : null
}

async function verifySignature(
  signingInput: string,
  signatureBytes: Uint8Array,
  jwk: JwkEntry,
  alg: 'ES256' | 'RS256',
): Promise<boolean> {
  const data = new TextEncoder().encode(signingInput)
  const signature = signatureBytes.slice()
  try {
    if (alg === 'ES256') {
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      )
      return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, cryptoKey, signature, data)
    }
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, signature, data)
  } catch {
    return false
  }
}

/**
 * Verify a Supabase access token locally via JWKS for read-only edge-cached routes.
 * Write and privileged routes keep using `/auth/v1/user` (`requireUser`) for instant revocation.
 */
export async function verifySupabaseJwt(
  env: Env,
  token: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<JwtCheckResult> {
  const parts = token.split('.')
  const headerPart = parts[0]
  const payloadPart = parts[1]
  const signaturePart = parts[2]
  if (parts.length !== 3 || !headerPart || !payloadPart || !signaturePart) {
    return { status: 'invalid' }
  }

  const header = parseHeader(decodeBase64Url(headerPart))
  const payload = parsePayload(decodeBase64Url(payloadPart))
  const signatureBytes = decodeBase64Url(signaturePart)
  if (!header || !payload || !signatureBytes) {
    return { status: 'invalid' }
  }

  if (header.alg === 'HS256') {
    return { status: 'fallback' }
  }
  if (header.alg !== 'ES256' && header.alg !== 'RS256') {
    return { status: 'invalid' }
  }
  const alg: 'ES256' | 'RS256' = header.alg
  const kid = typeof header.kid === 'string' && header.kid.length > 0 ? header.kid : undefined

  const baseUrl = supabaseBase(env)
  const sub = typeof payload.sub === 'string' ? payload.sub : ''
  if (!UUID_PATTERN.test(sub)) {
    return { status: 'invalid' }
  }
  if (payload.iss !== `${baseUrl}/auth/v1`) {
    return { status: 'invalid' }
  }
  if (!hasAuthenticatedAudience(payload.aud)) {
    return { status: 'invalid' }
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSeconds) {
    return { status: 'invalid' }
  }
  if (
    payload.nbf !== undefined &&
    (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf) || payload.nbf > nowSeconds + NBF_CLOCK_SKEW_SECONDS)
  ) {
    return { status: 'invalid' }
  }

  const nowMs = nowSeconds * 1000
  const keys = await loadJwks(env, { nowMs })
  if (!keys || keys.length === 0) {
    return { status: 'fallback' }
  }

  let signingKey = findSigningKey(keys, alg, kid)
  if (!signingKey && kid) {
    const refreshed = await loadJwks(env, { force: true, nowMs })
    if (!refreshed || refreshed.length === 0) {
      return { status: 'fallback' }
    }
    signingKey = findSigningKey(refreshed, alg, kid)
  }
  if (!signingKey) {
    return { status: 'invalid' }
  }

  const valid = await verifySignature(`${headerPart}.${payloadPart}`, signatureBytes, signingKey, alg)
  if (!valid) {
    return { status: 'invalid' }
  }

  return {
    status: 'verified',
    user: {
      id: sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
    },
  }
}
