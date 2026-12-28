import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'
import { post, rows } from '../../../../shared/ledger'
import type { Book, Command } from '../../../../shared/ledger'
import { expectedState } from './expectedState'
import type { Page, Preview, Sanction } from './types'

async function login(db:PGlite, uid:string) {
  await db.exec(`reset role; set role authenticated; set test.uid='${uid}'`)
}

export async function verifyGeneration(db:PGlite, admin:string, student:string) {
  await login(db,student)
  await expect(db.query("select public.sanction_generation(1,3,'EVT-FULL')")).rejects.toThrow(/Manager/)
  await expect(db.query("select public.sanction_page(1,3,true)")).rejects.toThrow(/Manager/)
  await expect(db.query("select public.sanction_page(2,3,false)")).rejects.toThrow(/account/)
  await login(db,admin)
  await expect(db.query("select public.generate_sanctions('EVT-FULL')")).rejects.toThrow(/permission/)
  await expect(db.query("select public.sanction_generation(1,1,'EVT-CLEAN')")).rejects.toThrow(/Completed/)
  const preview = async () => (await db.query<{v:Preview}>("select public.sanction_generation(1,1,'EVT-FULL') v")).rows[0].v
  const first = await preview()
  expect(first).toMatchObject({eligible:3, amount:150, deferred:0})
  await db.exec("reset role; insert into atenza_reviews.cases(org_id,event_id,student_id,requester,kind,due,proposed) values(1,'EVT-FULL','2026004',1,'mismatch',current_date,'Absent')")
  await login(db,admin)
  expect(await preview()).toMatchObject({eligible:2,deferred:1})
  await expect(db.query("select public.sanction_generation(1,1,'EVT-FULL',$1)",[first.token])).rejects.toThrow(/Preview changed/)
  await db.exec("reset role; delete from atenza_reviews.cases where student_id='2026004'")
}

export async function verifyPayments(db:PGlite, treasurer:string, auditor:string, student:string) {
  await db.exec(`reset role; begin;
    insert into public.officer_roles(user_id,org_id,role) values (4,1,'Treasurer'),(7,1,'Auditor');
  `)
  async function read() {
    await login(db,treasurer)
    const page = (await db.query<{v:Page}>('select public.sanction_page(1,4,true) v')).rows[0].v
    expect(page.rows.find(r=>r.user_id===7)?.resolution).toBe('waived')
    const row = page.rows.find(r=>r.user_id===6)
    if (!row) { throw new Error('Missing test sanction') }
    return row
  }
  async function prepare(row:Sanction,action:string,note='Office reference') {
    const result = await db.query<{v:{command:Command;revision:string}}>(
      'select public.sanction_action(1,4,$1,$2,$3,$4) v',[row.id,action,JSON.stringify(expectedState(row)),note])
    return result.rows[0].v
  }
  async function journal(uid:string, command:Command, revision?:string) {
    await db.exec('reset role')
    const book = (await db.query<{v:Book & {actor:string}}>('select public.finance_journal($1,1,null,null,null) v',[uid])).rows[0].v
    if (revision) { expect(book.revision).toBe(revision) }
    const request = crypto.randomUUID()
    const entry = post(book,book.actor,command,request+':1',new Date().toISOString())
    await db.query('select public.finance_journal($1,1,$2,$3,$4)',[uid,request,book.revision,JSON.stringify([entry])])
    return entry.id
  }
  await login(db,treasurer)
  const repeat = await db.query<{v:Preview}>("select public.sanction_generation(1,4,'EVT-FULL') v")
  expect(repeat.rows[0].v).toMatchObject({existing:3, eligible:0})
  await db.query("select public.sanction_generation(1,4,'EVT-FULL',$1)",[repeat.rows[0].v.token])
  const unpaid = await read()
  await db.exec("reset role; update public.sanctions set legacy_settled=true,status='paid' where user_id=6")
  const historical = await read()
  expect(historical.paidAt).toBeNull()
  expect(historical.paidCents).toBe(5000)
  await db.exec("reset role; update public.sanctions set legacy_settled=false,status='unpaid' where user_id=6")
  await login(db,treasurer)
  const payment = await prepare(unpaid,'pay')
  await journal(treasurer,payment.command,payment.revision)
  const paid = await read()
  expect(paid).toMatchObject({status:'paid',paidCents:5000})
  await db.exec('savepoint stale')
  await expect(prepare(unpaid,'pay')).rejects.toThrow(/Sanction changed/)
  await db.exec('rollback to stale')
  await expect(prepare(paid,'reverse','')).rejects.toThrow(/Reason/)
  await db.exec('rollback to stale')
  await login(db,student)
  const own = (await db.query<{v:Page}>('select public.sanction_page(1,6,false) v')).rows[0].v
  expect(own.rows).toHaveLength(1)
  expect(JSON.stringify(own)).not.toContain('Office reference')
  await login(db,treasurer)
  const reverse = await prepare(paid,'reverse')
  const parent = await journal(treasurer,reverse.command,reverse.revision)
  expect((await read()).locked).toBe(true)
  await journal(treasurer,{action:'endorse',parent,note:'Verified'})
  await journal(auditor,{action:'approve',parent,note:'Approved'})
  const reversed = await read()
  expect(reversed).toMatchObject({status:'unpaid',paidCents:0})
  const next = await prepare(reversed,'pay')
  await journal(treasurer,next.command,next.revision)
  await db.exec(`insert into public.attendance_summary(org_id,student_id,event_id,overall_status) values(1,'2026004','EVT-FULL','Present');
    insert into atenza_reviews.cases(org_id,event_id,student_id,requester,kind,due,proposed,state,finance_pending)
    values(1,'EVT-FULL','2026004',6,'correction',current_date,'Present','approved',true)`)
  const pending = await read()
  const refund = await prepare(pending,'refund')
  const source = await journal(treasurer,refund.command,refund.revision)
  await journal(treasurer,{action:'endorse',parent:source,note:'Verified'})
  await journal(auditor,{action:'approve',parent:source,note:'Approved'})
  await prepare(await read(),'refunded')
  expect(await read()).toMatchObject({resolution:'refunded',needsReview:false,refundedCents:5000})
  await db.exec('reset role')
  const snapshot = (await db.query<{v:Book}>('select public.finance_journal($1,1,null,null,null) v',[treasurer])).rows[0].v
  expect(rows(snapshot,'2026004').find(d=>d.id===unpaid.sanction_id)?.dueCents).toBe(0)
  expect(rows(snapshot,'2026005').find(d=>d.kind==='sanction')?.dueCents).toBe(0)
  await db.exec('rollback')
}
