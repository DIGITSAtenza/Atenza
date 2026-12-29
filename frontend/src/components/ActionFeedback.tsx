import type { ReactNode } from 'react'

interface ActionFeedbackProps {
  error?: string
  notice?: string
  pending?: string
  recovery?: ReactNode
}

export function ActionFeedback({ error, notice, pending, recovery }: ActionFeedbackProps) {
  const message = pending || (!error && notice)
  return (
    <>
      {error && !pending && (
        <div className="flash-message flash-danger" role="alert">{error} {recovery}</div>
      )}
      <div role="status" aria-atomic="true"
        className={message && !pending ? 'flash-message flash-success' : undefined}>{message}</div>
    </>
  )
}
