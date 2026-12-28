import { expect, it, vi } from 'vitest'
import { balance, sanctionReport, statusLabel } from '../../lib/sanctionReport'
import { collect } from './queries'
import { operations } from './operations'
import type { Sanction, Page } from './types'

vi.mock('../../lib/supabase', () => ({supabase:{}}))
vi.mock('../../lib/features', () => ({FINANCE_ENABLED:true}))
vi.mock('../../lib/api', () => ({apiRequest:vi.fn()}))

const row:Sanction = {
  id:1, user_id:3, name:'Student', student_id:'S1', event_id:'E1', sanction_id:'SAN-1',
  amount:50,status:'unpaid',reason:'Absent',events:{event_name:'Assembly',event_date:'2026-08-10'},
  paidAt:null,paidCents:0,refundedCents:0,waivedCents:0,resolution:null,review:null,reviewVersion:null,
  caseState:null,needsReview:false,source:null,sourceAmount:null,locked:false,exempt:false,legacy:false,canRequest:false,timeline:[],
}

it('combines partial payments and resolutions without double-counting collections',() => {
  const paid = {...row,status:'paid',paidCents:5000}
  const partial = {...row,paidCents:1250}
  const report = sanctionReport([paid,partial,{...row,resolution:'waived'},
    {...row,resolution:'refunded',refundedCents:5000},{...row,needsReview:true}])
  expect(report).toMatchObject({issued:5,assessed:25_000,outstanding:8750,collected:6250,refunded:5000,waived:5000,pending:5000})
  expect(report.events[0].outstanding).toBe(report.outstanding)
  expect(balance({...paid,resolution:'refunded'})).toMatchObject({outstanding:0,collected:0,refunded:5000})
  expect(statusLabel(partial)).toBe('Partially paid')
})

it('distinguishes reconciliation from payment and prohibits self-service changes',() => {
  const correction = {...row,needsReview:true,exempt:true}
  expect(statusLabel(correction)).toBe('Waiver pending')
  expect(operations(correction,'audit',2)).toEqual(['waived'])
  expect(operations(correction,'audit',3)).toEqual([])
  expect(operations(row,'manager',1)).toEqual([])
  expect(operations(row,'treasury',1)).toEqual(['pay'])
  const refund = {...correction,paidCents:5000,source:'payment'}
  expect(statusLabel(refund)).toBe('Refund pending')
  expect(operations(refund,'treasury',1)).toEqual(['refund'])
  expect(operations({...refund,locked:true},'treasury',1)).toEqual([])
  expect(operations({...refund,paidCents:0,refundedCents:5000},'treasury',1)).toEqual(['refunded'])
})

function page(after:number):Page {
  return {access:'manager',expected:1201,until:1201,
    rows:Array.from({length:Math.min(200,1201-after)},(_,i) => ({...row,id:after+i+1}))}
}

it('reads past server limits using one boundary and rejects overlapping pages',async () => {
  const signal = new AbortController().signal
  const result = await collect(async (after,until) => {
    expect(until).toBe(after ? 1201 : null)
    return page(after)
  },signal)
  expect(result.rows).toHaveLength(1201)
  expect(result.rows.at(-1)?.id).toBe(1)
  await expect(collect(async () => page(0),signal)).rejects.toThrow(/changed/)
})

it('discards in-flight pages on an identity change',async () => {
  const controller = new AbortController()
  const fetch = vi.fn(async () => {
    controller.abort()
    return page(0)
  })
  await expect(collect(fetch,controller.signal)).rejects.toThrow()
  expect(fetch).toHaveBeenCalledOnce()
})
