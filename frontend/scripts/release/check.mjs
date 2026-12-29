import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reference, decode, liveQuery, assess, baseline } from './report.mjs'

const mode = process.argv[2]
if (mode === 'baseline') {
  // Emit SQL only. The database owner reviews and runs it separately.
  process.stdout.write(baseline(reference(), false) + '\n')
} else {
  const target = process.argv[3]
  if (!['verify', 'report'].includes(mode) || !['staging', 'production'].includes(target)) {
    throw new Error('Specify verify or report and an environment')
  }
  /** @type {{ready:boolean,findings:import('./report.mjs').Finding[]}} */
  let report
  const directory = mkdtempSync(join(tmpdir(), 'readiness-'))
  try {
    const url = process.env.PROJECT_URL
    if (
      !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url ?? '') ||
      (target === 'production') !== (url === 'https://wtipcfahcisbbifqtowl.supabase.co') ||
      !process.env.READER_PASSWORD ||
      !process.env.READER_CA
    ) {
      throw new Error('Configuration unavailable')
    }
    const ca = join(directory, 'ca.pem')
    writeFileSync(ca, process.env.READER_CA, { mode: 0o600 })
    const host = new URL(url).hostname
    const env = {
      PATH: process.env.PATH,
      PGHOST: 'db.' + host,
      PGDATABASE: 'postgres',
      PGUSER: 'atenza_release_reader',
      PGPASSWORD: process.env.READER_PASSWORD,
      PGSSLMODE: 'verify-full',
      PGSSLROOTCERT: ca,
      PGCONNECT_TIMEOUT: '10',
      PGOPTIONS: '-c default_transaction_read_only=on',
    }
    if (process.env.READER_POOLER) {
      if (!/^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(process.env.READER_POOLER)) {
        throw new Error('Invalid host')
      }
      env.PGHOST = process.env.READER_POOLER
      env.PGUSER += '.' + host.split('.')[0]
    }
    const raw = execFileSync('psql', ['-X', '-w', '-Atq', '-v', 'ON_ERROR_STOP=1'], {
      env,
      input: liveQuery,
      encoding: 'utf8',
      timeout: 45_000,
      maxBuffer: 8_000_000,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    report = assess(reference(), decode(raw))
  } catch {
    report = {
      ready: false,
      findings: [
        {
          severity: 'Critical',
          migration: 'verification',
          blocking: true,
          issue: 'Live evidence unavailable',
          fix: 'Check the project, reader credentials, TLS, migration 045 and inventory',
        },
      ],
    }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
  const title = target + ' · ' + (report.ready ? 'Ready' : 'Blocked')
  const markdown =
    [
      '## ' + title,
      ...report.findings.map(
        (f) => '- ' + f.severity + ' · ' + f.migration + ' · ' + f.issue + ' — ' + f.fix,
      ),
    ].join('\n') + '\n'
  writeFileSync(target + '.md', markdown)
  writeFileSync(
    target + '.json',
    JSON.stringify({ target, checked: new Date().toISOString(), ...report }, null, 2),
  )
  console.log(markdown)
  if (!report.ready && mode === 'verify') {
    process.exitCode = 1
  }
}
