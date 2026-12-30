import type { Env } from '../env'

// Only internal bindings can reach this object. The name is the exact KV key,
// including the generation captured before the miss.
export async function coordinatedFill(
  env: Env,
  key: string,
  headers?: Record<string, string>,
): Promise<Response | null> {
  if (!env.ORG_FEED_FILLS || !env.ORG_FEED_CACHE) {
    return null
  }
  try {
    const stub = env.ORG_FEED_FILLS.getByName(key)
    return await stub.fetch(new Request('https://fill.internal/', { headers }))
  } catch {
    // Transport failure only. An upstream denial must never trigger a second read.
    return null
  }
}
