import { useConfirmation } from '../features/student-onboarding/useConfirmation'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PublicLayout from '../components/PublicLayout'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { Check, Eye, EyeOff } from 'lucide-react'

type Mode = 'signin' | 'forgot'

export default function LoginPage() {
  const { signIn, googleSignIn, recovery, session } = useAuth()
  const {remaining,resend}=useConfirmation()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null)
  const [resendSent, setResendSent] = useState(false)
  const [googleError, setGoogleError] = useState<string | null>(null)

  useEffect(() => {
    if (recovery) {
      void navigate('/reset-password', { replace: true })
    } else if (session) {
      void navigate('/', { replace: true })
    }
  }, [recovery, session, navigate])

  async function signin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setLoading(true)
    const err = await signIn(email, password)
    setLoading(false)
    if (err) {
      if (/not confirmed/i.test(err)) {
        setUnconfirmedEmail(email)
        setInfo('Supabase has not confirmed this email yet.')
      }
      setError(err)
    } else {
      setUnconfirmedEmail(null)
    }
  }

  async function resendConfirmation() {
    if (!unconfirmedEmail) {
      return
    }
    setError(null)
    setResendSent(false)
    setLoading(true)
    const resendError=await resend(unconfirmedEmail)
    setLoading(false)
    if (resendError) {
      setError(resendError)
    } else {
      setResendSent(true)
    }
  }

  async function forgot(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    setUnconfirmedEmail(null)
    setLoading(true)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setLoading(false)
    if (resetError) {
      setError(resetError.message)
    } else {
      setInfo('If that email exists, a password reset link has been sent.')
    }
  }

  async function continueWithGoogle() {
    setGoogleError(null)
    const err = await googleSignIn()
    if (err) {
      setGoogleError(err)
    }
  }

  return (
    <PublicLayout>
      <section className="auth-container" aria-labelledby="login-title">
        <aside className="campus login-art">
          <h2>Campus attendance,<br /><em>all in one place.</em></h2>
        </aside>
        <div className="auth-card">
          <div className="auth-header">
            <h1 id="login-title">{mode === 'signin' ? 'Welcome back' : 'Reset your password'}</h1>
            <p>{mode === 'signin' ? 'Sign in to your Atenza account.' : 'Enter the email you registered with.'}</p>
          </div>

          {error && <div className="flash-message flash-danger" role="alert">{error}</div>}
          {info && <div className="flash-message flash-success" role="status">{info}</div>}

          {mode === 'signin' ? (
            <form className="auth-form" onSubmit={(e) => { void signin(e) }}>
              <div className="form-group">
                <label htmlFor="login-email">Email</label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="login-password">Password</label>
                <div className="auth-password">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {unconfirmedEmail && (
                <div className="flash-message flash-warning">
                  <p style={{ margin: 0 }}>Your email isn&apos;t confirmed yet. Check your inbox, or resend the link:</p>
                  <button type="button" className="btn btn-link" onClick={() => { void resendConfirmation() }} disabled={loading || remaining>0}>
                    {remaining ? "Resend in "+remaining+"s" : resendSent ? <><Check size={16} aria-hidden="true" /> Resent — check your inbox</> : 'Resend confirmation email'}
                  </button>
                </div>
              )}

              <div className="form-actions auth-actions">
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  {loading ? 'Signing in…' : 'Sign in'}
                </button>
                <Link to="/register-email" className="auth-register">
                  Don&apos;t have an account? <span>Register</span>
                </Link>
              </div>
            </form>
          ) : (
            <form className="auth-form" onSubmit={(e) => { void forgot(e) }}>
              <div className="form-group">
                <label htmlFor="login-reset-email">Account email</label>
                <input
                  id="login-reset-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
                <small className="auth-hint">
                  We&apos;ll email a secure reset link from Supabase Auth.
                </small>
              </div>
              <div className="form-actions auth-actions">
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  {loading ? 'Sending…' : 'Send reset link'}
                </button>
                <button type="button" className="auth-register" onClick={() => setMode('signin')}>
                  Back to <span>Login</span>
                </button>
              </div>
            </form>
          )}

          {mode === 'signin' && (
            <>
              <div className="auth-divider" aria-hidden="true" />
              <div className="auth-aux">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => { void continueWithGoogle() }}
                  disabled={loading}
                >
                  Continue with Google
                </button>
                <button type="button" className="auth-reset-link" onClick={() => setMode('forgot')}>
                  Forgot password?
                </button>
                {googleError && <div className="flash-message flash-danger" role="alert">{googleError}</div>}
              </div>
            </>
          )}

          <p className="small muted auth-note">
            Need help? Contact your DIGITS officer.
          </p>
        </div>
      </section>
    </PublicLayout>
  )
}
