import { passwordError } from '../account-settings/validation'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import PublicLayout from '../../components/PublicLayout'
import { ProfileUnavailable } from '../../components/RouteGuard'
import { useAuth } from '../../context/AuthContext'
import { YEAR_SECTIONS } from '../../lib/types'
import { matches, progress, readProgress, resolveStudent } from './onboarding'
import type { Receipt } from './onboarding'
import { useConfirmation } from './useConfirmation'
import { useGoogleSignIn } from '../identity/useGoogleSignIn'

export default function Onboarding({ requireSession = false }: { requireSession?: boolean }) {
  const { session, loading, recovery } = useAuth()
  if (loading) {
    return <p role="status">Checking account…</p>
  }
  if (recovery) {
    return <Navigate to="/reset-password" replace />
  }
  if (requireSession && !session) {
    return <Navigate to="/login" replace />
  }
  return <Workflow key={session?.user.id ?? 'guest'} />
}

function Workflow() {
  const {
    signUp,
    signOut,
    session,
    profile,
    identityVerified,
    profileUnavailable,
    refreshProfile,
  } = useAuth()
  const account = session?.user.id ?? ''
  const [sent, setSent] = useState(() => readProgress('waiting') === 'yes')
  const google = useGoogleSignIn(!session && !sent)
  const { remaining, cooldown, resend } = useConfirmation()
  const [details, showDetails] = useState(false)
  const [receipt, setReceipt] = useState<Receipt>()
  const running = useRef(false)
  const [notice, setNotice] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [studentId, setStudentId] = useState('')
  const [lastName, setLastName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [middleInitial, setMiddleInitial] = useState('')
  const [year, setYear] = useState(() => readProgress(account + '/year'))
  const [section, setSection] = useState(() => readProgress(account + '/section'))
  const [gender, setGender] = useState('')
  const [contact, setContact] = useState('')

  const sections = Object.hasOwn(YEAR_SECTIONS, year) ? YEAR_SECTIONS[year] : []
  useEffect(() => {
    if (!account) {
      return
    }
    progress('waiting', '')
    progress(account + '/year', profile ? '' : year)
    progress(account + '/section', profile ? '' : section)
  }, [account, year, section, profile])

  async function run(action: () => Promise<void>) {
    if (running.current) {
      return
    }
    running.current = true
    setLoading(true)
    setError(null)
    setNotice('')
    try {
      await action()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Reconnect and try again.')
    } finally {
      running.current = false
      setLoading(false)
    }
  }
  async function submitCredentials() {
    if (passwordError(password, confirm)) {
      setError('Use at least six characters and enter the same password twice.')
      return
    }
    const result = await signUp(email.trim(), password, window.location.origin + '/login')
    if (result.error) {
      setError('Could not start registration. Check the email and password, or try signing in.')
      return
    }
    setPassword('')
    setConfirm('')
    if (result.needsConfirmation) {
      setSent(true)
      progress('waiting', 'yes')
      cooldown()
    }
  }
  async function submitProfile() {
    const result = await resolveStudent(
      studentId,
      details
        ? {
            last_name: lastName.trim(),
            first_name: firstName.trim(),
            middle_initial: middleInitial.trim().toUpperCase() || null,
            section,
            year_level: year,
            gender,
            contact: contact.trim() || null,
          }
        : null,
    )
    if (!result) {
      showDetails(true)
      return
    }
    setReceipt(result)
    await refreshProfile()
  }
  if (profileUnavailable) {
    return <ProfileUnavailable />
  }
  if (
    profile &&
    identityVerified &&
    !receipt &&
    profile.auth_user_id === account &&
    profile.is_active === 1 &&
    profile.is_verified === 1
  ) {
    return <Navigate to="/" replace />
  }
  const complete = !!(identityVerified && profile && receipt && matches(profile, account, receipt, studentId))
  const stage = receipt || profile ? 4 : session ? 3 : sent ? 2 : 1
  return (
    <PublicLayout>
      <div className="auth-container register-page">
        <div className="auth-card">
          <div className="auth-header">
            <p>Step {stage} of 4</p>
            <h1>
              {
                [
                  'Create your account',
                  'Verify your email',
                  'Student profile',
                  complete ? 'Registration complete' : 'Confirming your profile',
                ][stage - 1]
              }
            </h1>
          </div>
          {error && (
            <p className="flash-message flash-danger" role="alert">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {stage === 1 && (
            <form
              className="auth-form"
              onSubmit={(e) => {
                e.preventDefault()
                void run(submitCredentials)
              }}
            >
              <div className="form-section">
                <h3>Account Credentials</h3>
                <div className="form-group">
                  <label htmlFor="register-email">Email Address *</label>
                  <input
                    id="register-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="juan.delacruz@example.com"
                    autoComplete="email"
                    required
                  />
                  <small>We&apos;ll use this for your account and password recovery.</small>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="register-password">Create Password *</label>
                    <input
                      id="register-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="register-confirm-password">Confirm Password *</label>
                    <input
                      id="register-confirm-password"
                      type="password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      placeholder="Repeat password"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="form-actions auth-actions">
                <button className="btn btn-primary btn-block" disabled={loading} type="submit">
                  Continue
                </button>
                {google.enabled && (
                  <button
                    className="btn btn-ghost btn-block"
                    disabled={loading}
                    type="button"
                    onClick={() => {
                      void run(async () => setError(await google.signIn()))
                    }}
                  >
                    Continue with Google
                  </button>
                )}
                <Link to="/login" className="auth-register">
                  Already registered? <span>Sign in</span>
                </Link>
              </div>
            </form>
          )}
          {stage === 2 && (
            <div className="auth-form">
              <p>Open the confirmation link in your inbox, then sign in. Check spam if it hasn’t arrived.</p>
              <label className="form-group">
                Confirmation email
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <div className="form-actions auth-actions">
                <Link to="/login" className="btn btn-primary btn-block">
                  Go to sign in
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={!email.trim() || loading || remaining > 0}
                  onClick={() => {
                    void run(async () => {
                      const issue = await resend(email)
                      if (issue) {
                        setError(issue)
                      } else {
                        setNotice('Check your inbox for the new confirmation link.')
                      }
                    })
                  }}
                >
                  {remaining ? 'Resend in ' + remaining + 's' : 'Resend confirmation'}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  className="btn btn-link"
                  onClick={() => {
                    progress('waiting', '')
                    setSent(false)
                    setError(null)
                    setNotice('')
                  }}
                >
                  Correct email and register again
                </button>
              </div>
            </div>
          )}
          {stage === 3 && (
            <form
              className="auth-form"
              onSubmit={(e) => {
                e.preventDefault()
                void run(submitProfile)
              }}
            >
              <p>
                Signed in as <strong>{session?.user.email}</strong>
              </p>
              <p>
                Continue to link a matching student profile to this account. Existing memberships will stay
                unchanged.
              </p>
              <div className="form-group">
                <label htmlFor="student-id">Student ID</label>
                <input
                  id="student-id"
                  inputMode="numeric"
                  pattern="[0-9]{7}"
                  title="Enter seven digits"
                  required
                  readOnly={loading}
                  value={studentId}
                  onChange={(e) => {
                    setStudentId(e.target.value)
                    showDetails(false)
                    setError(null)
                  }}
                />
                <small>Enter all seven digits, including leading zeros.</small>
              </div>
              {details && (
                <>
                  <p>
                    New to DIGITS? Complete these fields to register. If you expected an existing profile, ask
                    your administrator to verify your ID and email.
                  </p>
                  <div className="form-section">
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="register-last-name">Last Name *</label>
                        <input
                          id="register-last-name"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Dela Cruz"
                          autoComplete="family-name"
                          required
                        />
                      </div>
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="register-first-name">First Name *</label>
                        <input
                          id="register-first-name"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Juan"
                          autoComplete="given-name"
                          required
                        />
                      </div>
                      <div className="form-group">
                        <label htmlFor="register-middle-initial">Middle Initial</label>
                        <input
                          id="register-middle-initial"
                          maxLength={1}
                          value={middleInitial}
                          onChange={(e) => setMiddleInitial(e.target.value)}
                          placeholder="M"
                          autoComplete="additional-name"
                        />
                      </div>
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="register-year">Year Level *</label>
                        <select
                          id="register-year"
                          value={year}
                          onChange={(e) => {
                            setYear(e.target.value)
                            setSection('')
                          }}
                          required
                        >
                          <option value="">Select Year Level</option>
                          {Object.keys(YEAR_SECTIONS).map((y) => (
                            <option key={y} value={y}>
                              {y}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group">
                        <label htmlFor="register-section">Section *</label>
                        <select
                          id="register-section"
                          value={section}
                          onChange={(e) => setSection(e.target.value)}
                          required
                          disabled={!year}
                        >
                          <option value="">{year ? 'Select Section' : 'Select Year First'}</option>
                          {sections.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <small className="small muted">
                          {year
                            ? `${sections[0] ?? ''} – ${sections.at(-1) ?? ''} available for ${year}`
                            : 'Choose year to see sections'}
                        </small>
                      </div>
                    </div>

                    <div className="form-group">
                      <label htmlFor="register-gender">Gender *</label>
                      <select
                        id="register-gender"
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        required
                      >
                        <option value="">Select Gender</option>
                        <option>Male</option>
                        <option>Female</option>
                        <option>Prefer not to say</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-section">
                    <h3>Contact Information</h3>
                    <div className="form-row">
                      <div className="form-group">
                        <label htmlFor="register-contact">Contact Number</label>
                        <input
                          id="register-contact"
                          type="tel"
                          value={contact}
                          onChange={(e) => setContact(e.target.value)}
                          placeholder="09XX-XXX-XXXX"
                          autoComplete="tel"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
              <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
                {loading ? 'Checking…' : details ? 'Register with DIGITS' : 'Continue'}
              </button>
            </form>
          )}
          {stage === 4 &&
            (complete ? (
              <>
                <p role="status">Your student profile and access are ready.</p>
                <Link className="btn btn-primary btn-block" replace to="/">
                  Open dashboard
                </Link>
              </>
            ) : (
              <>
                <p role="status">
                  {loading
                    ? 'Checking your profile and access…'
                    : 'Access could not be confirmed. Retry or contact your administrator.'}
                </p>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    void run(async () => { await refreshProfile() })
                  }}
                >
                  Retry
                </button>
              </>
            ))}
          {session && (
            <button
              className="btn btn-link"
              type="button"
              disabled={loading}
              onClick={() => {
                void run(async () => setError(await signOut()))
              }}
            >
              Sign out
            </button>
          )}
        </div>
      </div>
    </PublicLayout>
  )
}
