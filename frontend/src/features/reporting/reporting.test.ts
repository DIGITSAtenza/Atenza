import { expect, it, vi } from 'vitest'
import { collectPages } from './queries'
import { formatReport } from './formatting'
import { csvText } from './csv'
import { printable } from './print'
import { legacyFile, regenerate } from './history'
import type { Page } from './types'

const { single } = vi.hoisted(() => ({ single: vi.fn() }))
vi.mock('../../lib/supabase', () => {
  const query = { select: () => query, eq: () => query, abortSignal: () => query, single }
  return { supabase: { from: () => query } }
})

it.each([String.raw`\x4142`, 'QUI='])('reads legacy files in either storage encoding (%s)', async content => {
  single.mockResolvedValueOnce({data:{content,mime_type:'text/csv'},error:null})
  const file = await legacyFile(1, 2, new AbortController().signal)
  expect(await file.text()).toBe('AB')
})

function page(start: number, count: number, expected: number): Page {
  return {
    expected, until: expected || null, organization: 'Arts & Science', event: '<Design>', logo: null,
    rows: Array.from({ length: count }, (_,i) => ({id: start + i, cells: ['2026-12-29', null, ' =SUM(1,2)', 'A"\nB', '<img>', 'am_in', 'Late']})),
  }
}

it('retrieves 5,201 records in order with a fixed boundary and progress', async () => {
  const progress = vi.fn()
  const data = await collectPages(async (after, until) => {
    expect(until).toBe(after ? 5201 : null)
    return page(after + 1, Math.min(500, 5201 - after), 5201)
  }, new AbortController().signal, progress)
  expect(data.rows).toHaveLength(5201)
  expect(progress).toHaveBeenLastCalledWith(5201)
})

it('rejects repeated IDs, missing pages, boundary changes and failed requests', async () => {
  for (const next of [page(1,1,2), page(2,0,2), page(2,1,3), null]) {
    await expect(collectPages(async after => {
      if (!after) { return page(1,1,2) }
      if (!next) { throw new Error('Disconnected') }
      return next
    }, new AbortController().signal, vi.fn())).rejects.toThrow()
  }
})

it('stops paging on cancel', async () => {
  const control = new AbortController()
  const fetch = vi.fn(async () => page(1,1,2))
  await expect(collectPages(fetch,control.signal,() => control.abort())).rejects.toThrow()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('uses Manila dates, escapes print markup and protects spreadsheet cells', () => {
  const report = formatReport({ kind: 'attendance', format: 'csv', eventId: 'EVT/1' }, page(1,1,1), new Date('2026-12-28T16:01:00Z'))
  expect(report.filename).toBe('attendance-EVT_1-2026-12-29.csv')
  const csv = csvText(report)
  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv).toContain("' =SUM(1,2)")
  expect(csv).toContain('A""\nB')
  expect(csv).toContain('AM Time In')
  const html = printable(report)
  expect(html).toContain('Arts &amp; Science')
  expect(html).toContain('&lt;img&gt;')
  expect(html).toContain('table-header-group')
  expect(html).toContain('counter(page)')
})

it('regenerates from parameters and never broadens a deleted event to all events', () => {
  const item = {id: 8, report_kind: 'event', report_format: 'csv', event_id: 'EVT-1', filename: 'old.csv', created_at: '', record_count: 10} as const
  expect(regenerate(item)).toEqual({kind:'attendance',format:'csv',eventId:'EVT-1'})
  expect(regenerate({...item,event_id:null})).toBeNull()
  expect(regenerate({...item,report_kind:null})).toBeNull()
})
