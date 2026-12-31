import { expect, test } from 'vitest'
import { cashHeld, post, project, rows, standing } from '../../../shared/ledger'
import type { Command } from '../../../shared/ledger'
import { sampleBook } from './financeSample'

const student = '9999001',
  rep = '9999003',
  treasurer = '9999004',
  auditor = '9999005',
  desk = '9999006',
  period = '2026 first'
function fixture() {
  const b = sampleBook()
  const act = (actor: string, c: Command) => post(b, actor, c, String(b.log.length), new Date().toISOString())
  return { b, act }
}
test('attendance holds block only the affected paper release, allow cash and hide private review state', () => {
  const { b, act } = fixture()
  const release = { action: 'release', student, period }
  b.attendanceHolds = [{ student, period }]
  act(treasurer, { action: 'cash', student, cents: 20_000 })
  for (const viewer of [student, desk, treasurer]) {
    const account = project(b, viewer).accounts.find(a => a.person.id === student)
    expect(account?.clearance.find(c => c.period === period)).toMatchObject({ attendanceHold: true, eligible: false })
  }
  expect(project(b, rep).accounts.find(a => a.person.id === student)?.clearance.some(c => c.attendanceHold)).toBeFalsy()
  expect(() => act(desk, release)).toThrow()
  b.attendanceHolds = [{ student, period: '2026 second' }, { student: rep, period }]
  expect(standing(b, student, period).eligible).toBe(true)
  act(desk, release)
  expect(standing(b, student, period).released).toBe(true)
})

test('representative remittance reserves only its own charge; paper requires verification and releases once', () => {
  const { b, act } = fixture()
  const collect = { action: 'collect', student, debt: 'D11', cents: 5000 }
  const pending = act(rep, collect)
  expect(() => act(rep, collect)).toThrow()
  expect(() => act(rep, { ...collect, debt: 'D13' })).toThrow()
  const confirm = { action: 'confirm', parent: pending.id }
  expect(() => act(auditor, confirm)).toThrow()
  act(rep, { action: 'submit', parent: pending.id, ref: 'batch' })
  expect(() => act(rep, confirm)).toThrow()
  act(treasurer, { action: 'cash', student, cents: 15_000 })
  const release = { action: 'release', student, period }
  expect(() => act(desk, release)).toThrow()
  act(auditor, confirm)
  expect(() => act(treasurer, confirm)).toThrow()
  expect(() => act(treasurer, release)).toThrow()
  act(desk, release)
  expect(() => act(desk, release)).toThrow()
  expect(standing(b, student, period)).toMatchObject({ eligible: true, released: true })
  expect(project(b, desk).accounts.find((a) => a.person.id === student)?.items).toEqual([])
  expect(
    project(b, rep)
      .accounts.find((a) => a.person.id === student)
      ?.items.some((x) => x.kind === 'sanction'),
  ).toBe(false)
})
test('receipt reversal needs independent sign-off and reopens clearance without erasing release', () => {
  const { b, act } = fixture()
  const payment = act(treasurer, { action: 'cash', student, cents: 20_000 })
  act(desk, { action: 'release', student, period })
  const request = act(treasurer, { action: 'reverse', parent: payment.id, note: 'error' })
  const review = { parent: request.id, note: 'checked' }
  act(treasurer, { ...review, action: 'endorse' })
  expect(() => act(treasurer, { ...review, action: 'approve' })).toThrow()
  act(auditor, { ...review, action: 'approve' })
  expect(standing(b, student, period)).toMatchObject({ eligible: false, released: true, balance: 20_000 })
  expect(cashHeld(b, treasurer)).toBe(0)
})
test('partial imports, GCash and cash transfers reconcile without duplicate income', () => {
  const { b, act } = fixture()
  const historical = { action: 'import', student, debt: 'D11', ref: 'OLD1', cents: 2500 }
  act(treasurer, historical)
  expect(() => act(treasurer, historical)).toThrow()
  const request = {
    action: 'gcash',
    student,
    cents: 2500,
    ref: 'X00011',
    note: 'test',
    proof: 'data:image/jpeg;base64,/9j/2Q==',
  }
  const gcash = act(student, request)
  expect(project(b, treasurer).history.find((e) => e.id === gcash.id)?.proof).toBeUndefined()
  expect(() => act(rep, { action: 'evidence', parent: gcash.id })).toThrow()
  act(treasurer, { action: 'evidence', parent: gcash.id })
  expect(project(b, treasurer).history.find((e) => e.id === gcash.id)?.proof).toBe(request.proof)
  expect(() => act(student, request)).toThrow()
  act(treasurer, { action: 'confirm', parent: gcash.id })
  expect(rows(b, student)[0].dueCents).toBe(0)
  act(treasurer, { action: 'cash', student, cents: 5000 })
  const transfer = act(treasurer, { action: 'transfer', target: auditor, cents: 3000 })
  act(auditor, { action: 'accept', parent: transfer.id })
  expect([cashHeld(b, 'GCash'), cashHeld(b, treasurer), cashHeld(b, auditor)]).toEqual([2500, 2000, 3000])
})
test('semester close is blocked while attendance holds remain open', () => {
  const { b, act } = fixture()
  b.attendanceHolds = [{ student, period }]
  expect(() => act(treasurer, { action: 'close', period, note: 'Closing term' })).toThrow(
    /Resolve pending items before closing/i,
  )
  b.attendanceHolds = []
  expect(act(treasurer, { action: 'close', period, note: 'Closing term' }).action).toBe('close')
})

test('sanction payment remarks stay private and resolved charges leave no clearance balance', () => {
  const { b, act } = fixture()
  const entry = act(treasurer,{action:'cash',student,debt:'D13',cents:100,note:'Private reference'})
  expect(project(b,student).history.find(item=>item.id===entry.id)?.note).toBe('')
  expect(project(b,treasurer).history.find(item=>item.id===entry.id)?.note).toBe('Private reference')
  const debt = b.debts.find(item=>item.id==='D13')
  if (!debt) { throw new Error('Missing test charge') }
  debt.sanctionResolution='refunded'
  debt.cancelled=true
  expect(rows(b,student).find(item=>item.id==='D13')).toMatchObject({paid:0,dueCents:0})
})

test('project exposes workflow completion state while keeping officer identity private from students', () => {
  const { b, act } = fixture()
  const admin = '9999007'
  const appeal = act(student, { action: 'appeal', student, debt: 'D13', cents: 5000, note: 'Medical excuse' })
  expect(project(b, treasurer).history.find((e) => e.id === appeal.id)).toMatchObject({
    reviewed: false,
    endorsed: false,
    endorsedBy: '',
  })
  act(admin, { action: 'review', parent: appeal.id, note: 'Attendance verified' })
  expect(() => act(admin, { action: 'review', parent: appeal.id, note: 'Duplicate review' })).toThrow()
  act(treasurer, { action: 'endorse', parent: appeal.id, note: 'Endorsed' })
  expect(project(b, treasurer).history.find((e) => e.id === appeal.id)).toMatchObject({
    reviewed: true,
    endorsed: true,
    endorsedBy: treasurer,
  })
  expect(project(b, student).history.find((e) => e.id === appeal.id)?.endorsedBy).toBe('')

  const cash = act(treasurer, { action: 'cash', student, debt: 'D11', cents: 5000 })
  expect(project(b, treasurer).history.find((e) => e.id === cash.id)?.adjusted).toBe(false)
  const refund = act(treasurer, { action: 'refund', parent: cash.id, note: 'Duplicate payment' })
  expect(project(b, treasurer).history.find((e) => e.id === cash.id)?.adjusted).toBe(true)
  act(treasurer, { action: 'endorse', parent: refund.id, note: 'Verified' })
  act(auditor, { action: 'approve', parent: refund.id, note: 'Approved' })
  expect(project(b, student).history.find((e) => e.id === refund.id)?.acked).toBe(false)
  act(student, { action: 'ack', parent: refund.id })
  expect(project(b, student).history.find((e) => e.id === refund.id)?.acked).toBe(true)
})
