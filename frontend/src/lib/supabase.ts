import { createClient } from '@supabase/supabase-js'
import { rememberRecovery } from '../features/identity/recovery'

const url: unknown = import.meta.env.VITE_SUPABASE_URL
const anonKey: unknown = import.meta.env.VITE_SUPABASE_ANON_KEY

if (typeof url !== 'string' || !url || typeof anonKey !== 'string' || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env.local')
}

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
})

// The SDK can consume the callback before the React provider mounts.
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') { rememberRecovery(session) }
  if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session)) { rememberRecovery(null) }
})
