import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'

export async function verifyOnboarding(db: PGlite) {
  const details = {
    first_name: 'Sam',
    last_name: 'Example',
    gender: 'Female',
    year_level: '1st Year',
    section: 'AI11',
  }
  async function login(email: string, provider = 'email', confirmed = true) {
    const uid = crypto.randomUUID()
    await db.exec('reset role')
    await db.query(
      'insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,case when $3 then now() end,$4)',
      [uid, email, confirmed, JSON.stringify({ provider })],
    )
    await db.exec(`set role authenticated;set test.uid='${uid}'`)
    return uid
  }
  const call = async (sid: string, fields: object | null = null) =>
    (
      await db.query<{ v: { status: string; org_id?: number; user_id?: number } }>(
        'select public.student_onboarding($1,$2::jsonb) v',
        [sid, fields ? JSON.stringify(fields) : null],
      )
    ).rows[0].v
  await login('unconfirmed@example.org', 'email', false)
  expect(await call('0001122', details)).toEqual({ status: 'verify' })
  await expect(db.query("select public.register_student('0001122','{}')")).rejects.toThrow()
  const account = await login('new@example.org')
  expect(await call('12x4567', details)).toEqual({ status: 'invalid' })
  expect(await call('0001122')).toEqual({ status: 'details' })
  expect(await call('0001122', {})).toEqual({ status: 'invalid' })
  const created = await call('0001122', details)
  expect(created).toMatchObject({ status: 'created', org_id: 1 })
  expect(await call('0001122', details)).toEqual({ ...created, status: 'existing' })
  // Supabase can attach a second provider to the same Auth identity.
  await db.exec('reset role')
  await db.query('update auth.users set raw_app_meta_data=$1 where id=$2', [
    JSON.stringify({ provider: 'google', providers: ['email', 'google'] }), account,
  ])
  await db.exec(`set role authenticated;set test.uid='${account}'`)
  expect(await call('0001122')).toEqual({ ...created, status: 'existing' })
  expect(await call('0001123', details)).toEqual({ status: 'blocked' })
  await login('new-google@example.org', 'google')
  expect(await call('0001124')).toEqual({ status: 'details' })
  const google = await call('0001124', details)
  expect(google).toMatchObject({ status: 'created', org_id: 1 })
  expect(await call('0001124')).toEqual({ ...google, status: 'existing' })
  await db.exec(`reset role;
    insert into public.users(student_id,first_name,last_name,gender,section,year_level,email,org_id,is_active,is_admin)
    select '009900'||i,'Imported','Student','Female','AI11','1st Year','user'||i||'@example.org',2,1,0 from generate_series(1,6) i;
    insert into public.officer_roles(user_id,org_id,role) select id,2,'Secretary' from public.users where student_id='0099002';
    update public.memberships set is_admin=true where user_id=(select id from public.users where student_id='0099003');
    update public.users set is_super_admin=true where student_id='0099004';
    update public.users set is_active=0 where student_id='0099005';
  `)
  await login('wrong@example.org')
  expect(await call('0099001')).toEqual(await call('0088000'))
  expect(await call('0099001', details)).toEqual({ status: 'blocked' })
  await login('USER1@example.org', 'google')
  expect(await call('0088000')).toEqual({ status: 'details' })
  expect(await call('0088000', details)).toEqual({ status: 'blocked' })
  expect(await call('0099001')).toMatchObject({ status: 'linked', org_id: 2 })
  expect(await call('0099001')).toMatchObject({ status: 'existing', org_id: 2 })
  for (const i of [2, 3, 4, 5, 6]) {
    if (i === 6) {
      await db.exec('reset role;update public.organizations set is_active=false where id=2')
    }
    await login('user' + i + '@example.org')
    expect(await call('009900' + i)).toEqual({ status: 'details' })
    expect(await call('009900' + i, details)).toEqual({ status: 'blocked' })
  }
  await login('rate@example.org')
  for (let i = 0; i < 10; i++) {
    await call('0088000')
  }
  expect(await call('0088000')).toEqual({ status: 'limited' })
  await expect(db.query('select * from atenza_private.onboarding_attempts')).rejects.toThrow()
  await db.exec('reset role')
  expect(
    (
      await db.query(
        "select count(*)::int as n from atenza_private.onboarding_attempts where outcome='linked'",
      )
    ).rows,
  ).toEqual([{ n: 1 }])
  expect(
    (
      await db.query(
        "select count(*)::int as n from public.users where student_id like '009900%' and auth_user_id is not null",
      )
    ).rows,
  ).toEqual([{ n: 1 }])
}
