export interface Review {
  id: string
  version: number
  student: string
  kind: 'correction' | 'mismatch'
  state: 'submitted' | 'reviewing' | 'approved' | 'rejected'
  due: string
  overdue: boolean
  original: string | null
  current: string | null
  proposed: string
  financePending: boolean
  appealed: boolean
  canReconcile: boolean
  canDecide: boolean
  canAppeal: boolean
  files: string[]
  timeline: { at: string; action: Action; note: string }[]
}
export interface List {
  reviewer: boolean
  investigator: boolean
  canRequest: boolean
  eventName: string
  deadline: string
  items: Review[]
}
export interface Group { event: string; name: string; total: number; overdue: number; finance: number }
export const actions = {
  correction: 'Request correction', mismatch: 'Report identity mismatch', appeal: 'Submit appeal',
  approve: 'Approve change', reject: 'Reject change', recommend: 'Add private recommendation',
  reopen: 'Reopen requests for seven days', reconciled: 'Record completed reconciliation',
}
export type Action = keyof typeof actions
export interface Draft { note: string; mark: string; files: File[]; request?: string }
export const states = { submitted: 'Pending review', reviewing: 'Under investigation', approved: 'Approved', rejected: 'Rejected' }
export const historyLabels = {
  correction: 'Correction requested', mismatch: 'Identity mismatch reported', appeal: 'Appeal submitted',
  approve: 'Approved', reject: 'Rejected', recommend: 'Private recommendation', reconciled: 'Financial reconciliation recorded',
  reopen: 'Requests reopened',
}
