// Requires local PostgreSQL tools on PATH. Never connects to an existing cluster.
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { replay } from './release/replay.mjs'

const portFinder = createServer()
await new Promise((resolve) => {
  portFinder.listen(0, '127.0.0.1', resolve)
})
const port = String(portFinder.address().port)
await new Promise((resolve) => {
  portFinder.close(resolve)
})
const dir = mkdtempSync(join(tmpdir(), 'atenza-release-'))
const cluster = join(dir, 'db')
const password = randomUUID()
const pwfile = join(dir, 'pw')
writeFileSync(pwfile, password, { mode: 0o600 })
const options = { windowsHide: true, env: { ...process.env, PGPASSWORD: password, PGCLIENTENCODING: 'utf8' } }
const args = [
  '-X',
  '-h',
  '127.0.0.1',
  '-p',
  port,
  '-U',
  'postgres',
  '-d',
  'postgres',
  '-v',
  'ON_ERROR_STOP=1',
  '-Atq',
]
/** @param {string} input */
const sql = (input) =>
  execFileSync('psql', args, {
    ...options,
    input,
    maxBuffer: 32 * 1024 * 1024,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  })
/** @type {import('node:child_process').ChildProcess|undefined} */
let server
try {
  execFileSync(
    'initdb',
    ['-D', cluster, '-U', 'postgres', '-A', 'scram-sha-256', '--pwfile', pwfile, '-E', 'utf8', '--no-locale'],
    options,
  )
  server = spawn(
    'postgres',
    ['-D', cluster, '-h', '127.0.0.1', '-p', port, ...(process.platform === 'win32' ? [] : ['-k', dir])],
    { ...options, stdio: 'ignore' },
  )
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      execFileSync('pg_isready', ['-h', '127.0.0.1', '-p', port, '-U', 'postgres'], options)
      break
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, 250)
      })
    }
  }
  sql(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid',true)::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;`)
  replay(sql, process.argv.includes('--generate'))
} catch (error) {
  console.error(error instanceof Error ? error.message.slice(0, 350) : 'Replay failed')
  process.exitCode = 1
} finally {
  if (server && server.exitCode === null) {
    const processHandle = server
    const closed = new Promise((resolve) => {
      processHandle.once('exit', resolve)
    })
    execFileSync('pg_ctl', ['-D', cluster, '-W', 'stop'], options)
    await closed
  }
  rmSync(dir, { recursive: true, force: true })
}
