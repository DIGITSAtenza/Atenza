import { ReviewProvider } from '../features/attendance-reviews/ReviewProvider'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { UserProfile } from '../lib/types'
import type { ScannerIdentity } from '../lib/scannerIdentity'
import { useIdentityHydration } from '../features/identity/useIdentityHydration'

interface SignUpResult {
  error: string | null
  needsConfirmation: boolean
}

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: UserProfile | null
  scanner: ScannerIdentity | null
  profileUnavailable: boolean
  identityVerified: boolean
  scanVerified: boolean
  roles: string[]
  loading: boolean
  recovery: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string, emailRedirectTo?: string) => Promise<SignUpResult>
  googleSignIn: () => Promise<string | null>
  signOut: () => Promise<string | null>
  savedBeforeFailure?: boolean
  refreshProfile: (afterSave?: boolean) => Promise<UserProfile | void>
  finishRecovery: () => Promise<void>
  resetStatus: 'idle' | 'signing-out' | 'retry' | 'done'
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const user = session?.user ?? null
  const { identity, loading, profileUnavailable, scanVerified, hydration } = useIdentityHydration(user?.id)
  const { profile, roles, scanner } = identity
  const [resetStatus, setResetStatus] = useState<AuthContextValue['resetStatus']>('idle')
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    // INITIAL_SESSION also fires for a restored session. Don't let protected
    // deep links redirect until that account's profile and roles are ready.
    let account: string | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id
      clearTimeout(timer)
      hydration.setAccount(id, event === 'SIGNED_OUT')
      if (id !== account || !id) {
        setRecovery(false)
      }
      account = id
      setSession(session)
      // Run Supabase calls outside the auth callback's session lock.
      if (id) { timer = setTimeout(() => { void hydration.load(id) }, 0) }
      if (event === 'PASSWORD_RECOVERY') { setResetStatus('idle'); setRecovery(true) }
      if (event === 'SIGNED_IN') { setResetStatus('idle') }
    })

    return () => {
      clearTimeout(timer)
      hydration.dispose()
      subscription.unsubscribe()
    }
  }, [hydration])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (!error) { setRecovery(false) }
    return error?.message ?? null
  }, [])

  const signUp = useCallback(
    async (email: string, password: string, emailRedirectTo?: string): Promise<SignUpResult> => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: emailRedirectTo ? { emailRedirectTo } : undefined,
      })
      return {
        error: error?.message ?? null,
        needsConfirmation: !error && !data.session,
      }
    },
    [],
  )

  const googleSignIn = useCallback(async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}` },
    })
    return error?.message ?? null
  }, [])

  const signOut = useCallback(async () => {
    const failure = 'Could not sign out. Check your connection and try again.'
    try {
      const { error } = await supabase.auth.signOut()
      return error ? failure : null
    } catch {
      return failure
    }
  }, [])

  const finishRecovery = useCallback(async () => {
    setRecovery(false)
    setResetStatus('signing-out')
    setResetStatus(await signOut() ? 'retry' : 'done')
  }, [signOut])

  const refreshProfile = useCallback(async (afterSave = false) => {
    if (user) { return hydration.load(user.id, afterSave) }
  }, [user, hydration])

  return (
    <AuthContext.Provider
      value={{ session, user, profile, roles, scanner, savedBeforeFailure: identity.savedBeforeFailure, identityVerified: identity.status === 'verified', scanVerified, profileUnavailable, loading, recovery, signIn, signUp, googleSignIn, signOut, finishRecovery, resetStatus, refreshProfile }}
    >
      <ReviewProvider org={profile?.org_id ?? 0} actor={profile?.id ?? 0} identity={user?.id ?? ''}>
        {children}
      </ReviewProvider>
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) { throw new Error('useAuth must be used within AuthProvider') }
  return ctx
}
