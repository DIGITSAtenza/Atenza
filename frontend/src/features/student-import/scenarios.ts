import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'

export async function verifyImports(db: PGlite, admin: string, student: string) {
  const login = (uid: string) => db.exec(`reset role; set role authenticated; set test.uid='${uid}'`)
  const request = crypto.randomUUID()
  const base = {
    student_id: '0012345',
    first_name: 'Ana',
    contact: '+639171234567',
    last_name: 'Test',
    section: 'AI11',
    gender: 'F',
    year_level: '1st Year',
  }
  const cross = {
    ...base,
    student_id: '2026003',
    first_name: 'OrgB',
    last_name: 'Officer',
    email: 'officer@example.org',
  }
  const run = async (action: string, rows: object[] = [], key = request, org = 1) =>
    (
      await db.query<{ v: unknown }>("select public.student_import($1,1,$2,$3::jsonb,'test.csv',$4) v", [
        org,
        action,
        JSON.stringify(rows),
        key,
      ])
    ).rows[0].v
  await db.exec(`reset role;
    delete from public.memberships where user_id=5 and org_id=1;
    update public.users set email='officer@example.org' where id=5;
    insert into auth.users(id,email,email_confirmed_at) select auth_user_id::uuid,email,now() from public.users where id=5;`)
  await login(student)
  await expect(run('history')).rejects.toThrow()
  await login(admin)
  expect(await run('preview', [{ ...base, contact: '+639171234567+1' }])).toMatchObject({ statuses: ['invalid'] })
  await expect(run('preview', [base], request, 2)).rejects.toThrow()
  await expect(db.query("select public.bulk_import_profiles('[]')")).rejects.toThrow()
  expect(await run('preview', [base, base, { ...cross, email: 'wrong@example.org' }])).toMatchObject({
    statuses: ['duplicate', 'duplicate', 'unresolved'],
  })
  expect(await run('preview', [base, cross])).toMatchObject({ statuses: ['create', 'link'] })
  const rows = [
    { ...base, decision: 'create' },
    { ...cross, decision: 'link' },
    { ...base, student_id: 'bad' },
  ]
  const result = await run('commit', rows)
  expect(result).toMatchObject({
    created: 1,
    linked: 1,
    skipped: 1,
    statuses: ['created', 'linked', 'invalid'],
  })
  expect(await run('commit', rows)).toEqual(result)
  await expect(run('commit', [base])).rejects.toThrow(/changed/)
  expect(await run('commit', rows, crypto.randomUUID())).toMatchObject({
    statuses: ['conflict', 'conflict', 'invalid'],
  })
  const history = await run('history')
  expect(history).toHaveLength(2)
  expect(JSON.stringify(history)).not.toContain(cross.email)
  await db.exec('reset role')
  expect(
    (await db.query('select is_admin from public.memberships where org_id=1 and user_id=5')).rows,
  ).toEqual([{ is_admin: false }])
}
