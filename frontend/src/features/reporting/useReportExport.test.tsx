// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useReportExport } from './useReportExport'
import type { Page } from './types'

const { auth, load, record, download } = vi.hoisted(() => ({
  auth: {profile: {id:1, org_id:1, is_admin:1}, roles: [] as string[], user: {id:'a'}},
  load: vi.fn<() => Promise<Page>>(), record: vi.fn(), download: vi.fn(),
}))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('./queries', () => ({ queryReport: load }))
vi.mock('./history', () => ({ recordExport: record }))
vi.mock('../../lib/reports', async importOriginal => ({...await importOriginal<object>(),downloadBlob:download}))

const csv = {kind:'analytics', format:'csv'} as const
const result = {organization:'Club', event:null, logo:null, expected:1, until:1, rows:[{id:1,cells:['Event','EVT','2026-01-01',1,1,0]}]}
let root: ReturnType<typeof createRoot>
let api: ReturnType<typeof useReportExport>
function Host() {
  const result = useReportExport()
  useLayoutEffect(() => { api = result })
  return null
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  auth.profile = {id:1,org_id:1,is_admin:1}
  auth.user.id = 'a'
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Host />))
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('delivers once when history fails, without offering a second download', async () => {
  load.mockResolvedValue(result)
  record.mockRejectedValueOnce(new Error('offline'))
  await act(async () => { await Promise.all([api.run(csv),api.run(csv)]) })
  expect(download).toHaveBeenCalledTimes(1)
  expect(record).toHaveBeenCalledTimes(1)
  expect(api.message).toContain('history')
  expect(api.retry).toBeNull()
})

it('skips delivery and history on an empty or interrupted request', async () => {
  load.mockResolvedValueOnce({...result,rows:[]}).mockRejectedValueOnce(new Error('offline'))
  await act(async () => api.run(csv))
  expect(api.message).toContain('No attendance')
  await act(async () => api.run(csv))
  expect(api.retry).toEqual(csv)
  expect(download).not.toHaveBeenCalled()
  expect(record).not.toHaveBeenCalled()
})

it.each(['account','organization','cancel','sign-out'])('discards a pending print on %s', async change => {
  const close = vi.fn()
  const print = vi.fn()
  vi.stubGlobal('open', () => ({document:{body:{}}, close, print}))
  let finish!: (page: Page) => void
  load.mockImplementationOnce(() => new Promise(resolve => {finish = resolve}))
  let work!: Promise<void>
  await act(async () => {work = api.run({...csv,format:'pdf'})})
  await act(async () => {
    if (change === 'account') { auth.user.id = 'b' }
    if (change === 'organization') { auth.profile.org_id = 2 }
    if (change === 'sign-out') { auth.user.id = '' }
    if (change === 'cancel') { api.cancel() }
    root.render(<Host />)
  })
  expect(close).toHaveBeenCalled()
  await act(async () => {finish(result); await work})
  expect(print).not.toHaveBeenCalled()
  expect(record).not.toHaveBeenCalled()
})
