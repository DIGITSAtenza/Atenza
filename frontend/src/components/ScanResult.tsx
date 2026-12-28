import { CircleCheck, CircleX, Clock, Cloud, Info, ScanLine, Send, TriangleAlert } from 'lucide-react'
import type { Outcome } from '../features/attendance/delivery'

const states = {
  starting: ['idle', ScanLine, 'Starting camera…'],
  ready: ['idle', ScanLine, 'Ready to scan'],
  idle: ['idle', ScanLine, 'Scanner idle'],
  sending: ['info', Send, 'Saved locally · Sending…'],
  synced: ['success', CircleCheck, 'Recorded'],
  duplicate: ['queued', TriangleAlert, 'Already recorded'],
  queued: ['info', Cloud, 'Saved offline · Pending sync'],
  alreadyQueued: ['queued', Clock, 'Already queued · Pending sync'],
  retryable: ['queued', Clock, 'Saved locally · Retry sync'],
  needs_review: ['queued', Clock, 'Sent for review · Not counted yet'],
  dismissed: ['error', CircleX, 'Dismissed · Not counted'],
  rejected: ['error', CircleX, 'Not recorded'],
  failed: ['error', CircleX, 'Not saved'],
  unavailable: ['error', CircleX, 'Camera unavailable'],
  uncertain: ['queued', Info, 'Sync unconfirmed'],
} as const

type LocalStatus = Exclude<keyof typeof states, Outcome['status']>
export type ScanFeedback = { id?: string; detail: string } & (Outcome | { status: LocalStatus })

export default function ScanResult({ feedback, hideIdentity }: { feedback: ScanFeedback; hideIdentity?: boolean }) {
  const [tone, Icon, label] = feedback.status === 'synced' && feedback.mark?.toLowerCase() === 'late'
    ? ['queued', Clock, 'Recorded'] as const : states[feedback.status]
  const mark = feedback.status === 'synced' && feedback.mark
  const student = feedback.status === 'synced' && feedback.student
  return (
    <div className={`scan-result ${tone}`} role="status" aria-live="polite" aria-atomic="true">
      <strong><Icon size={20} aria-hidden="true" />{label}{mark && ` · ${mark}`}</strong>
      {!hideIdentity && <span>{student && `${student} · `}{feedback.detail}</span>}
      {feedback.status === 'rejected' && <span>{feedback.reason}. Check Review &amp; sync.</span>}
    </div>
  )
}
