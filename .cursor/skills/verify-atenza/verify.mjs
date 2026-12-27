#!/usr/bin/env node
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const frontend = resolve('frontend')
const temp = join(tmpdir(), 'opencode')
const { chromium } = createRequire(join(temp, 'atenza-browser/package.json'))('playwright-core')
const { preview } = await import(pathToFileURL(join(frontend, 'node_modules/vite/dist/node/index.js')))
const mode = process.argv[2] ?? 'journey'
assert(['doctor', 'journey'].includes(mode))
const base = join(temp, 'atenza-evidence')
await mkdir(base, { recursive: true })
const evidence = await mkdtemp(join(base, `${mode}-`))
console.log('EVIDENCE', evidence)
const scratch = await mkdtemp(join(temp, 'atenza-build-'))
const output = join(scratch, 'dist')
const proof = { mode, requests: [], errors: [], dialogs: [], screenshots: [], passed: false }
let server, browser, page

async function shot(name) {
  await page.screenshot({ path: join(evidence, `${name}.png`), fullPage: true, animations: 'disabled' })
  proof.screenshots.push(name)
}

const button = name => page.getByRole('button', { name, exact: true })
const visible = text => page.getByText(text).first().waitFor()
async function confirm(name, expected) {
  const [dialog] = await Promise.all([
    page.waitForEvent('dialog').then(async d => {
      proof.dialogs.push(d.message())
      if (d.type() === 'confirm' && expected.test(d.message())) await d.accept()
      else await d.dismiss()
      return d
    }),
    button(name).click(),
  ])
  assert.equal(dialog.type(), 'confirm')
  assert.match(dialog.message(), expected)
}

async function doctor() {
  await page.getByRole('heading', { name: 'Finance test desk' }).waitFor()
  assert.equal(await page.getByLabel('Act as').inputValue(), '9999004')
  assert.equal(await page.getByRole('combobox', { name: /^Account/ }).inputValue(), '9999001')
  await page.getByRole('heading', { name: 'Ana Santos' }).waitFor()
  await visible(/Required ₱200\.00/)
  await visible(/Not cleared · Paper not released/)
}

async function journey() {
  const actor = page.getByLabel('Act as')
  await page.getByLabel(/Cash tendered/).fill('200')
  await shot('01-review')
  await confirm('Confirm cash received', /cash · Ana Santos · ₱200\.00/)
  await visible(/Required ₱0\.00/)
  await visible(/Financially cleared · Paper not released/)
  await shot('02-paid')
  await button('Activity').click()
  await button('Receipt').click()
  await visible(/Payment acknowledgment/)
  await visible(/Membership · ₱50\.00/)
  await visible(/IT Week · ₱100\.00/)
  await visible(/Orientation absence · ₱50\.00/)
  assert.equal(await page.getByText(/Outreach/).count(), 0)
  await shot('03-receipt')
  await actor.selectOption('9999001')
  await visible(/Financially cleared · Paper not released/)
  await visible(/Required ₱0\.00/)
  await shot('04-student')
  await actor.selectOption('9999006')
  await page.getByRole('combobox', { name: /^Account/ }).selectOption('9999001')
  await visible(/Financially cleared · Paper not released/)
  assert.doesNotMatch(await page.locator('body').innerText(), /₱/)
  await shot('05-secretary')
  await confirm('Confirm paper released', /Release 2026 first paper to Ana Santos/)
  await visible(/Financially cleared · Paper released/)
  assert(await button('Confirm paper released').isDisabled())
  await shot('06-released')
  await actor.selectOption('9999001')
  await visible(/Financially cleared · Paper released/)
  await shot('07-student-release')
  await page.reload()
  await doctor()
  await shot('08-reset')
}

try {
  execFileSync(process.execPath, ['node_modules/astro/astro.js', 'build', '--outDir', output], {
    cwd: frontend, stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, VITE_FINANCE_FOUNDATIONS: 'true', PUBLIC_STAGING: 'true',
      VITE_SUPABASE_URL: 'http://127.0.0.1:1', VITE_SUPABASE_ANON_KEY: 'local-verification', VITE_API_BASE: '' },
  })
  const html = await readFile(join(output, 'index.html'), 'utf8')
  proof.build = createHash('sha256').update(html).digest('hex')
  server = await preview({ configFile: false, root: scratch, envDir: false, publicDir: false,
    preview: { host: '127.0.0.1', port: 0, open: false } })
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  proof.url = `${origin}/finance/test`
  browser = await chromium.launch(process.env.ATENZA_BROWSER ? { executablePath: process.env.ATENZA_BROWSER } : { channel: 'msedge' })
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await context.route('**/*', route => {
    const req = route.request()
    const { origin: host, pathname } = new URL(req.url())
    const allowed = host === origin && ['GET', 'HEAD'].includes(req.method()) && !pathname.startsWith('/api/')
    proof.requests.push({ method: req.method(), host, pathname, allowed })
    return allowed ? route.continue() : route.abort()
  })
  page = await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', error => proof.errors.push(error.message))
  const response = await page.goto(proof.url)
  assert.equal(await response.text(), html)
  await doctor()
  await shot('00-ready')
  console.log('READY', proof.url, proof.build)
  if (mode === 'journey') await journey()
  assert.deepEqual(proof.errors, [])
  assert.deepEqual(proof.requests.filter(r => !r.allowed), [])
  proof.passed = true
} catch (error) {
  proof.failure = error.message.slice(0, 1200)
  if (page) await shot('failure').catch(() => {})
  throw error
} finally {
  await browser?.close()
  if (server) await new Promise(resolve => server.httpServer.close(resolve))
  await rm(scratch, { recursive: true, force: true })
  await writeFile(join(evidence, 'proof.json'), JSON.stringify(proof, null, 2))
  console.log('CLEAN', scratch)
}
console.log('PASS', mode)
