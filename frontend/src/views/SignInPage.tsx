import { useState } from 'react'
import SignInCard from '../components/SignInCard'
import { Navigate } from 'react-router-dom'
import { useGoogleSignIn } from '../features/identity/useGoogleSignIn'

export default function SignInPage() {
  const google = useGoogleSignIn()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (google.enabled === null) { return <p role="status">Checking sign-in options…</p> }
  if (!google.enabled) { return <Navigate to="/login" replace /> }

  async function handleGmailSignIn() {
    setError(null)
    setLoading(true)
    const err = await google.signIn()
    // Success navigates away via the OAuth redirect; only failures return here.
    setLoading(false)
    if (err) {
      setError(err)
    }
  }

  return (
    <SignInCard
      onGmailSignIn={handleGmailSignIn}
      loading={loading}
      error={error}
      brand="DIGITS Attendance"
    />
  )
}
