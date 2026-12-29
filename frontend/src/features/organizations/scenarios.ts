import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'
import type { Organization } from './administration'

export async function verifyOrganizations(db:PGlite,admin:string,other:string) {
  const login=(uid:string)=>db.exec(`reset role; set role authenticated; set test.uid='${uid}'`)
  async function command(action:string,fields:object={},org=3) {
    return (await db.query<{v:Organization[]}>('select public.organization_admin($1,$2,$3::jsonb) v',
      [org,action,JSON.stringify(fields)])).rows[0].v
  }
  const request=crypto.randomUUID()
  const reserve=async(key=request)=> (await db.query<{v:{student_id:string;email:string;user_id:number|null}}>(
    "select public.reserve_org_admin($1,3,$2,'{\"first\":\"Ada\",\"last\":\"Lovelace\"}') v",[admin,key])).rows[0].v
  await db.exec(`reset role;
    insert into public.organizations(id,name,slug) values(3,'Club C','club-c');
    select setval(pg_get_serial_sequence('public.users','id'),100);
  `)
  await login(other)
  for (const action of ['add', 'remove', 'promote', 'demote']) {
    await expect(command(action, {}, 2)).rejects.toThrow(/Not authorized/)
  }
  await expect(command('read')).rejects.toThrow()
  await expect(command('add',{student:'2026001',admin:true})).rejects.toThrow()
  await login(admin)
  await expect(reserve()).rejects.toThrow()
  await expect(command('add',{student:'2026001'})).rejects.toThrow(/administrator first/)
  await command('add',{student:'2026001',admin:true})
  await expect(command('add',{student:'2026001'})).rejects.toThrow(/Already/)
  const change={user:3,expected:true,reason:'Rotation'}
  await expect(command('remove',change)).rejects.toThrow(/last administrator/)
  await expect(command('demote',change)).rejects.toThrow(/last administrator/)
  await expect(command('deactivate')).rejects.toThrow(/reason/)
  await command('deactivate',{reason:'Term ended'})
  await expect(command('add',{student:'2026002'})).rejects.toThrow(/Activate/)
  await db.exec('reset role')
  await expect(reserve()).rejects.toThrow()
  await login(admin)
  await command('activate')
  await db.exec('reset role')
  const pending=await reserve()
  expect(await reserve()).toEqual(pending)
  const insert=(key:string,email:string)=>db.query(
    'insert into auth.users(id,email,raw_app_meta_data) values($1,$2,$3::jsonb)',
    [crypto.randomUUID(),email,JSON.stringify({atenza_admin_request:key})])
  await expect(insert(request,'wrong@example.org')).rejects.toThrow()
  expect((await reserve()).user_id).toBeNull()
  await insert(request,pending.email)
  expect((await reserve()).user_id).toBeTruthy()
  await expect(insert(request,pending.email)).rejects.toThrow()
  const abandoned=crypto.randomUUID()
  const second=await reserve(abandoned)
  await login(admin)
  await command('cancel',{request:abandoned,reason:'No longer needed'})
  await command('demote',change)
  await expect(command('remove',change)).rejects.toThrow(/changed/)
  await command('remove',{...change,expected:false})
  const [view]=await command('read')
  expect(view).toMatchObject({members:1,admins:1,pending:[]})
  expect(view.history.at(-1)).toMatchObject({action:'org_remove',details:expect.stringContaining('Rotation')})
  await db.exec('reset role')
  await expect(insert(abandoned,second.email)).rejects.toThrow()
  await db.exec('insert into auth.users(id) values(gen_random_uuid())')
  for (const email of ['', 'custom@example.org']) {
    const key=crypto.randomUUID()
    const identity=crypto.randomUUID()
    const check=async()=> (await db.query<{v:{email:string;user_id:number|null}}>(
      'select public.reserve_org_admin($1,3,$2,$3::jsonb) v',
      [admin,key,JSON.stringify({first:'Test',last:'Admin',email})])).rows[0].v
    const reservation=await check()
    const metadata=JSON.stringify({atenza_admin_request:key})
    await db.transaction(async tx=>{
      await tx.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,'{}')",[identity,reservation.email])
      await tx.query('update auth.users set raw_app_meta_data=$1 where id=$2',[metadata,identity])
      await tx.query('update auth.users set email_confirmed_at=now() where id=$1',[identity])
    })
    const linked=await check()
    expect(linked.user_id).toBeTruthy()
    await db.query(`update auth.users set raw_app_meta_data=raw_app_meta_data||'{"provider":"email"}' where id=$1`,[identity])
    expect(await check()).toEqual(linked)
    expect((await db.query('select is_admin from public.memberships where org_id=3 and user_id=$1',[linked.user_id])).rows)
      .toEqual([{is_admin:true}])
  }

  // Simulate an identity committed before 046 without firing the replacement trigger.
  const stale=crypto.randomUUID()
  const identity=crypto.randomUUID()
  const reservation=await reserve(stale)
  await db.exec('alter table auth.users disable trigger atenza_finish_org_admin')
  await db.query('insert into auth.users(id,email,raw_app_meta_data) values($1,$2,$3)',
    [identity,reservation.email,JSON.stringify({atenza_admin_request:stale})])
  await db.exec('alter table auth.users enable trigger atenza_finish_org_admin')
  const recover=(key:string)=>db.query('select atenza_reviews.link_reserved_admin($1,$2)',[key,identity])
  await expect(recover(stale)).rejects.toThrow()
  await db.query('update auth.users set email_confirmed_at=now() where id=$1',[identity])
  await expect(recover(abandoned)).rejects.toThrow()
  await login(admin)
  await expect(recover(stale)).rejects.toThrow()
  await db.exec('reset role')
  await recover(stale)
  expect((await reserve(stale)).user_id).toBeTruthy()
  await expect(recover(stale)).rejects.toThrow(/already linked/)

}
