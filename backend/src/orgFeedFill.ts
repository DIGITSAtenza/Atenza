import type { Env } from './env'
import { getBearerToken } from './lib/http'
import { FORCED_REFRESH_COOLDOWN_MS, JWKS_KV_KEY, refreshSigningKeys } from './lib/jwks'
import { FEED_TTL_SECONDS, fetchOrgFeedFromSupabase } from './lib/orgFeedCache'
import { SupabaseError } from './lib/supabase'

interface Fill {
  body: string
  expires: number
}

const FEED_KEY_PATTERN = /^org-feed:([1-9]\d*):(initial|[a-f0-9-]{36})$/

function json(fill: Fill): Response {
  return new Response(fill.body, { headers: { 'Content-Type': 'application/json' } })
}

function parseOrgId(key: string): number | null {
  const match = FEED_KEY_PATTERN.exec(key)
  const orgId = Number(match?.[1])
  return Number.isSafeInteger(orgId) ? orgId : null
}

// Each generation has its own object. Share the serialized result, never a
// response stream, request, user token or membership decision.
export class OrgFeedFill {
  private readonly key: string
  private pending?: Promise<Fill>
  private recent?: Fill
  private nextForcedRefresh = 0

  constructor(state: { id: Pick<DurableObjectId, 'name'> }, private readonly env: Env) {
    this.key = state.id.name ?? ''
  }

  async fetch(request: Request): Promise<Response> {
    const now = Date.now()
    const isJwks = this.key === JWKS_KV_KEY
    const orgId = isJwks ? null : parseOrgId(this.key)
    const token = isJwks ? null : getBearerToken(request.headers.get('Authorization'))
    if (!isJwks && (!token || orgId === null)) {
      return new Response(null, { status: 400 })
    }

    const force =
      isJwks &&
      request.headers.get('Cache-Control') === 'no-cache' &&
      now >= this.nextForcedRefresh

    try {
      // Late misses can arrive after the first write but before KV propagation.
      if (!this.pending && !force && this.recent && now < this.recent.expires) {
        return json(this.recent)
      }
      this.pending ??= this.populate(isJwks, orgId, token).then((fill) => {
        this.recent = fill
        if (force) {
          this.nextForcedRefresh = Date.now() + FORCED_REFRESH_COOLDOWN_MS
        }
        return fill
      }).finally(() => {
        this.pending = undefined
      })
      return json(await this.pending)
    } catch (error) {
      const status = error instanceof SupabaseError ? error.status : 502
      return new Response(null, { status })
    }
  }

  private async populate(isJwks: boolean, orgId: number | null, token: string | null): Promise<Fill> {
    if (isJwks) {
      const keys = await refreshSigningKeys(this.env)
      if (!keys?.length) {
        throw new SupabaseError('Signing keys unavailable', 502)
      }
      return { body: JSON.stringify(keys), expires: Date.now() + FORCED_REFRESH_COOLDOWN_MS }
    }

    if (!token || orgId === null) {
      throw new SupabaseError('Invalid fill request', 400)
    }
    const feed = await fetchOrgFeedFromSupabase(this.env, token, orgId, this.key)
    return { body: JSON.stringify(feed), expires: Date.parse(feed.cachedAt) + FEED_TTL_SECONDS * 1000 }
  }
}
