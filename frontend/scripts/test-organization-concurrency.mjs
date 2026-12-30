// Requires local PostgreSQL tools on PATH. Never connects to an existing cluster.
import { execFileSync, execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'
import { createServer } from 'node:net'
import '../supabase/fresh/build.mjs'

const portFinder=createServer()
await new Promise(resolve=>{ portFinder.listen(0,'127.0.0.1',resolve) })
const port=String(portFinder.address().port)
await new Promise(resolve=>{ portFinder.close(resolve) })
const dir=mkdtempSync(join(tmpdir(),'atenza-org-test-'))
const cluster=join(dir,'db')
const password=randomUUID()
const pwfile=join(dir,'pw')
writeFileSync(pwfile,password,{mode:0o600})
const options={windowsHide:true,env:{...process.env,PGPASSWORD:password,PGCLIENTENCODING:'utf8'}}
const args=['-X','-h','127.0.0.1','-p',port,'-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-Atq']
const sql=input=>execFileSync('psql',args,{...options,input,encoding:'utf8',stdio:['pipe','pipe','pipe']})
let server
try {
  execFileSync('initdb',['-D',cluster,'-U','postgres','-A','scram-sha-256','--pwfile',pwfile,'-E','utf8','--no-locale'],options)
  server=spawn('postgres',['-D',cluster,'-h','127.0.0.1','-p',port],{...options,stdio:'ignore'})
  for (let attempt=0;attempt<60;attempt++) {
    try {
      execFileSync('pg_isready',['-h','127.0.0.1','-p',port,'-U','postgres'],options)
      break
    } catch {
      await new Promise(resolve=>{setTimeout(resolve,250)})
    }
  }
  sql(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid',true)::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;`)
  sql(readFileSync(new URL('../supabase/fresh/atenza-init.sql',import.meta.url),'utf8'))
  const actor=randomUUID()
  sql(`insert into public.users(id,student_id,first_name,last_name,section,year_level,gender,org_id,auth_user_id,is_active,is_verified,is_admin,is_super_admin)
    values (1,'ADMIN001','One','Admin','N/A','N/A','N/A',1,'${actor}',1,1,1,true),
           (2,'ADMIN002','Two','Admin','N/A','N/A','N/A',1,gen_random_uuid()::text,1,1,1,false);`)
  sql("select setval(pg_get_serial_sequence('public.users','id'),2)")
  const submit=key=>promisify(execFile)('psql',[...args,'-c',`begin; set role authenticated; set test.uid='${actor}';
    select public.student_import(1,1,'commit','[{"student_id":"0012345","last_name":"Test","first_name":"One",
      "section":"AI11","gender":"F","year_level":"1st Year","decision":"create"}]','roster.csv','${key}')->>'created';
    select pg_sleep(0.3); commit;`],options)
  const key=randomUUID()
  const simultaneous=await Promise.all([submit(key),submit(key),submit(randomUUID())])
  assert.equal(simultaneous[0].stdout,simultaneous[1].stdout)
  assert.equal(Number(simultaneous[0].stdout)+Number(simultaneous[2].stdout),1)
  assert.equal(sql('select count(*) from atenza_reviews.student_imports').trim(),'2')
  assert.equal(sql("select count(*) from public.users where student_id='0012345'").trim(),'1')
  console.log('Simultaneous roster imports and retry passed.')
  const student=randomUUID()
  sql(`insert into auth.users(id,email,email_confirmed_at) values('${student}','signup@example.org',now())`)
  const register=()=>promisify(execFile)('psql',[...args,'-c',`begin; set role authenticated; set test.uid='${student}';
    select public.student_onboarding('0023456','{"first_name":"Sam","last_name":"Test","section":"AI11",
      "year_level":"1st Year","gender":"Female"}')->>'status';
    select pg_sleep(0.3); commit;`],options)
  const registrations=await Promise.all([register(),register()])
  assert.deepEqual(registrations.map(r=>r.stdout.trim()).sort(),['created','existing'])
  assert.equal(sql("select count(*) from public.memberships m join public.users u on u.id=m.user_id where u.student_id='0023456'").trim(),'1')
  console.log('Concurrent registration and retry passed.')
  sql("insert into public.organizations(id,name,slug) values (2,'Club','club'); insert into public.memberships(user_id,org_id,is_admin) values (1,2,true)")
  const switchOrg=id=>promisify(execFile)('psql',[...args,'-c',`begin; set role authenticated; set test.uid='${actor}';
    select public.switch_org(${id}) ->> 'org_id'; select pg_sleep(0.1); commit;`],options)
  const switches=await Promise.all([switchOrg(2),switchOrg(1)])
  assert.deepEqual(switches.map(r=>r.stdout.trim()),['2','1'])
  await switchOrg(1)
  sql("update public.organizations set is_active=false where id=2")
  await assert.rejects(switchOrg(2),/Workspace unavailable/)
  assert.equal(sql('select org_id from public.users where id=1').trim(),'1')
  console.log('Concurrent switches and inactive workspace rejection passed.')
  const demote=id=>promisify(execFile)('psql',[...args,'-c',`begin; set role authenticated; set test.uid='${actor}';
    select public.organization_admin(1,'demote','{"user":${id},"expected":true,"reason":"Rotation"}');
    select pg_sleep(0.4); commit;`],options)
  const results=await Promise.allSettled([demote(1),demote(2)])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  assert.match(results.find(r=>r.status==='rejected').reason.stderr,/last administrator/)
  assert.equal(sql('select count(*) from public.memberships where org_id=1 and is_admin').trim(),'1')
  console.log('Fresh install and simultaneous demotions passed.')
} finally {
  if (server && server.exitCode===null) {
    const closed=new Promise(resolve=>{server.once('exit',resolve)})
    execFileSync('pg_ctl',['-D',cluster,'-W','stop'],options)
    await closed
  }
  rmSync(dir,{recursive:true,force:true})
}
