import { expect, test } from 'vitest'
import { activityExportRows } from './files'
import type { Transaction } from './format'

test('permission activity exports identify the target without a zero payment amount', () => {
  const entries: Transaction[] = [
    {
      at: '2026-12-28T08:00:00.000Z',
      id: 'permission-1',
      student: '',
      target: 'STU002',
      debt: 'campaign-1',
      action: 'grant',
      cents: 0,
      actor: 'ADMIN001',
      note: 'grant',
      proof: undefined,
      parent: '',
      period: '',
      ref: '',
      parts: [],
      hasProof: false,
      pending: false,
      submitted: false,
      unresolved: false,
      reviewed: false,
      endorsed: false,
      endorsedBy: '',
      approved: false,
      acked: false,
      adjusted: false,
      accepted: false,
    },
    {
      at: '2026-12-28T08:01:00.000Z',
      id: 'permission-2',
      student: '',
      target: 'STU003',
      debt: '',
      action: 'desk',
      cents: 0,
      actor: 'ADMIN001',
      note: 'revoke',
      proof: undefined,
      parent: '',
      period: '',
      ref: '',
      parts: [],
      hasProof: false,
      pending: false,
      submitted: false,
      unresolved: false,
      reviewed: false,
      endorsed: false,
      endorsedBy: '',
      approved: false,
      acked: false,
      adjusted: false,
      accepted: false,
    },
  ]

  expect(activityExportRows(entries)).toEqual([
    ['Time', 'Reference', 'Student', 'Target', 'Campaign', 'Action', 'PHP', 'Actor', 'Note'],
    ['2026-12-28T08:00:00.000Z', 'permission-1', '', 'STU002', 'campaign-1', 'grant', '', 'ADMIN001', 'grant'],
    ['2026-12-28T08:01:00.000Z', 'permission-2', '', 'STU003', '', 'desk', '', 'ADMIN001', 'revoke'],
  ])
})
