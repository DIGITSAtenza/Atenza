import { Link } from 'react-router-dom'

export type SignInCardProps = {
  /** Fired when the user chooses the Gmail identity-verification path. */
  onGmailSignIn: () => void | Promise<void>
  /** Shows a pending/disabled button while the OAuth redirect is in flight. */
  loading?: boolean
  /** Inline failure message (e.g. the string returned by `googleSignIn()`). */
  error?: string | null
  /** Brand label shown above the card and in the heading. */
  brand?: string
}

/**
 * Standalone Gmail sign-in / identity-verification card.
 *
 * Uses semantic theme tokens (`bg-page`, `bg-surface`, `text-ink`, `text-muted`,
 * `border-line`) so contrast stays >=4.5:1 in both light and dark themes.
 * `border-solid` is explicit because Tailwind preflight is deliberately OFF.
 */
function GmailIcon() {
  return (
    <svg
      className="h-[1.125rem] w-[1.125rem] shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  )
}

export default function SignInCard({
  onGmailSignIn,
  loading = false,
  error = null,
  brand = 'atenza',
}: SignInCardProps) {
  return (
    <div className="flex min-h-screen min-h-dvh items-center justify-center bg-page p-6">
      <div className="flex w-full flex-col items-center">
        <p className="mb-6 text-sm font-semibold tracking-tight text-muted">{brand}</p>

        <div className="w-full max-w-md rounded-3xl border border-solid border-line bg-surface p-8 text-center shadow-sm">
          <h1 className="mb-2 text-2xl font-bold text-ink">Sign in to {brand}</h1>
          <p className="mx-auto mb-6 max-w-xs text-sm text-muted">
            Use your school Gmail account to verify your identity and access your profile.
          </p>

          <button
            type="button"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-0 bg-brand px-4 py-3 font-semibold text-white transition-colors duration-200 hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            onClick={() => {
              void onGmailSignIn()
            }}
            disabled={loading}
            aria-busy={loading || undefined}
          >
            <GmailIcon />
            {loading ? 'Redirecting…' : 'Sign in with Gmail'}
          </button>

          {error && (
            <p className="flash-message flash-danger mt-3 text-left text-xs leading-5" role="alert">
              {error}
            </p>
          )}

          <div className="mt-5">
            <Link to="/login" className="btn btn-ghost btn-block">
              Sign in with email and password instead
            </Link>
          </div>

          <p className="mt-5 text-xs leading-5 text-muted">
            Access is restricted to verified organization members. Contact your DIGITS officer if you need account assistance.
          </p>
        </div>
      </div>
    </div>
  )
}
