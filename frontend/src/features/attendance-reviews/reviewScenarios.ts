import { expect } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import type { Group, List } from './types'

// Exercise the real RPC on the migrated integrity fixture after the sanctions run.
export async function verifyReviews(db: PGlite, admin:string, student:string, finance:string, secretary:string) {
  async function login(uid:string) {
    await db.exec(`reset role; set role authenticated; set test.uid = '${uid}';`)
  }
  async function call<T>(action:string, data:object = {}) {
    const result = await db.query<{value:T}>(
      "select public.attendance_cases(1,'EVT-FULL',$1,$2::jsonb) as value",
      [action,JSON.stringify({note:'Review notes', ...data})])
    return result.rows[0].value
  }
  const list = () => call<List>('list')
  await db.exec("insert into public.officer_roles(user_id,org_id,role) values(4,1,'Treasurer')")
  await login(student)
  await expect(call('list',{actor:1})).rejects.toThrow(/Account changed/)
  await expect(db.query("select public.attendance_cases(2,'EVT-FULL','list')")).rejects.toThrow(/membership/)
  expect((await list()).canRequest).toBe(false)
  await expect(call('correction',{mark:'Present'})).rejects.toThrow(/window closed/)
  await login(admin)
  await call('reopen')
  await login(student)
  expect((await list()).canRequest).toBe(true)
  const request = '40000000-0000-4000-8000-000000000001'
  const file = {mime:'application/pdf',data:'JVBERi0='}
  await expect(call('correction',{mark:'Present',files:[file,file,file,file]})).rejects.toThrow(/Maximum three/)
  const input = {request,mark:'Present',files:[file]}
  const {id} = await call<{id:string}>('correction',input)
  await expect(call('correction',{mark:'Late'})).rejects.toThrow(/duplicate key/i)
  expect(await call('status',{request})).toEqual({saved:true})
  expect(await call('correction',input)).toEqual({saved:true})
  expect((await list()).items[0].timeline).toHaveLength(1)
  await expect(call('approve',{id,version:1})).rejects.toThrow(/unavailable/)
  await login(secretary)
  expect(await call('status',{request})).toEqual({saved:false})
  await call('recommend',{id,version:1})
  await login(admin)
  await expect(call('approve',{id,version:1})).rejects.toThrow(/Review changed/)
  await db.exec("reset role; update atenza_reviews.cases set due=current_date-2 where event_id='EVT-FULL'")
  await login(admin)
  await db.exec("reset role; insert into atenza_reviews.cases(org_id,event_id,student_id,requester,kind,due,proposed) values(1,'EVT-CLEAN','2026002',1,'mismatch',current_date+3,'Absent')")
  await login(admin)
  expect((await call<Group[]>('inbox')).map(g => [g.event,g.overdue])).toEqual([['EVT-FULL',1],['EVT-CLEAN',0]])
  await db.exec("reset role; delete from atenza_reviews.cases where event_id='EVT-CLEAN'")
  await login(admin)
  await call('reject',{id,version:2})
  await login(student)
  expect((await list()).items[0].timeline.map(h => h.action)).toEqual(['correction','reject'])
  await db.exec("reset role; update atenza_reviews.cases set decided=now()-interval '4 days' where event_id='EVT-FULL'")
  await login(student)
  await expect(call('appeal',{id,version:3})).rejects.toThrow(/Appeal expired/)
  await db.exec("reset role; update atenza_reviews.cases set decided=now()-interval '3 days' where event_id='EVT-FULL'")
  await login(student)
  await call('appeal',{id,version:3})
  await login(admin)
  await expect(call('approve',{id,version:4})).rejects.toThrow(/unavailable/)
  await db.exec("reset role; update public.memberships set is_admin=true where user_id=3 and org_id=1")
  await db.exec("reset role; insert into public.attendance_summary(org_id,student_id,event_id,overall_status) values(1,'2026005','EVT-FULL','Late')")
  await login(secretary)
  await expect(call('approve',{id,version:4})).rejects.toThrow(/Attendance changed/)
  await db.exec("reset role; delete from public.attendance_summary where student_id='2026005' and event_id='EVT-FULL'")
  await login(secretary)
  await call('approve',{id,version:4})
  await login(finance)
  expect((await call<Group[]>('inbox'))[0]).toMatchObject({finance:1,total:0})
  expect((await list()).items[0].files).toEqual([])
  await expect(call('reconciled',{id,version:5})).rejects.toThrow(/Resolve the sanction/)
  const row = (await db.query<{item:Record<string,string>}>("select item from jsonb_array_elements(public.sanction_page(1,4,true)->'rows') item where item->>'student_id'='2026005'")).rows[0].item
  const expected = {status:'unpaid',paid:0,waived:0,version:5,case:id,source:null,exempt:true,amount:50,resolution:null}
  await db.query("select public.sanction_action(1,4,$1,'waived',$2,'Correction confirmed')",[row.id,JSON.stringify(expected)])
  expect(await call('inbox')).toEqual([])
  await db.exec('reset role')
  expect((await db.query("select id from public.notifications where user_id=4 and title='Financial reconciliation pending'")).rows).toHaveLength(1)
  expect((await db.query<{action:string}>("select action from atenza_reviews.history order by seq")).rows.map(row => row.action))
    .toEqual(['correction','recommend','reject','appeal','approve','reconciled'])
  await db.exec("update public.memberships set is_admin=false where user_id=3 and org_id=1; delete from public.officer_roles where user_id=4")
}
