import type { Session } from '@supabase/supabase-js'

// Routing only. Keep the marker tied to one Supabase session across token
// refreshes and tabs, without copying the access or refresh token.
const key = 'atenza:password-recovery'
let inMemory: string | null = null

function sessionId(session: Session) {
  try {
    const payload = session.access_token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
    const claims: unknown = JSON.parse(atob(payload))
    if (claims && typeof claims === 'object' && 'session_id' in claims && typeof claims.session_id === 'string') {
      return claims.session_id
    }
  } catch { /* No restorable session identifier. */ }
  return null
}

export function rememberRecovery(session: Session | null, updated = false) {
  const id = session && sessionId(session)
  inMemory = id && updated ? 'updated:' + id : id
  try {
    if (inMemory) { localStorage.setItem(key, inMemory) }
    else { localStorage.removeItem(key) }
  } catch { /* Storage unavailable. Keep recovery in this page only. */ }
}

export function recoveryPhase(session: Session | null) {
  const id = session && sessionId(session)
  if (!id) { return 'idle' }
  let marker = inMemory
  try { marker = localStorage.getItem(key) } catch { /* Use in-memory state. */ }
  if (marker === id) { return 'recovery' }
  return marker === 'updated:' + id ? 'retry' : 'idle'
}
