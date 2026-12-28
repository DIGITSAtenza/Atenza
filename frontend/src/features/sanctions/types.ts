import type { SanctionRow } from '../../lib/sanctionReport'

export type Access = 'treasury' | 'audit' | 'manager' | 'personal'
export interface Scope { org: number; actor: number; manage: boolean }
export interface Sanction extends SanctionRow {
  sanction_id: string
  user_id: number
  student_id: string
  name: string
  reason: string
  paidAt: string | null
  paidCents: number
  refundedCents: number
  waivedCents: number
  resolution: 'waived' | 'refunded' | null
  review: string | null
  reviewVersion: number | null
  caseState: string | null
  needsReview: boolean
  source: string | null
  sourceAmount: number | null
  locked: boolean
  exempt: boolean
  legacy: boolean
  canRequest: boolean
  timeline: {at:string; action:string; actor:string | null; note:string | null}[]
}
export type Operation = 'pay' | 'reverse' | 'refund' | 'waived' | 'refunded' | 'reconcile'
export interface Preview {
  name: string; date: string; eligible: number; exempt: number; existing: number
  deferred: number; amount: number; token: string
}
export interface Page {
  rows: Sanction[]; access: Access; expected: number | null; until: number | null
}
