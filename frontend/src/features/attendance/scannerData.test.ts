import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { manilaDate } from '../../lib/attendanceDate'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import { loadRecentScans, loadScannerEvents } from './scannerData'

const request = vi.fn<typeof fetch>()
const client = createClient('https://scanner.invalid', 'test', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: request },
})

function params(index: number) {
  return Object.fromEntries(new URL(String(request.mock.calls[index][0])).searchParams)
}

const future = Array.from({ length: 100 }, (_, i) => ({
  id: i + 1,
  event_id: `EVT-${i + 1}`,
  event_name: `Event ${i + 1}`,
  event_date: '2099-08-20',
}))
const today = {
  id: 104, event_id: 'EVT-TODAY', event_name: 'Assembly', event_date: manilaDate(),
  verify_identity: true, station_names: ['Gate A'],
}

beforeEach(() => {
  request.mockReset()
})

describe('scannerData', () => {
  it('puts today first on a fresh scanner even with a full page of future events', async () => {
    request.mockResolvedValueOnce(Response.json(future)).mockResolvedValueOnce(Response.json([
      { ...today, id: 102, event_id: 'EVT-PAST', event_date: '2020-01-01' }, today,
    ]))

    const result = await loadScannerEvents(9, '', client)
    expect(result).toMatchObject({ ok: true, selected: null, missingSelected: false })
    if (!result.ok) { return }
    expect(result.events).toHaveLength(102)
    expect(result.events[0]).toEqual(today)
    expect(result.events.at(-1)?.event_id).toBe('EVT-PAST')
    const scope = { org_id: 'eq.9', status: 'not.in.(completed,cancelled)', order: 'id.asc', limit: '100' }
    expect(params(0)).toMatchObject(scope)
    expect(params(1)).toMatchObject({ ...scope, id: 'gt.100' })
  })

  it('restores the saved event from a later page and detects a closed selection', async () => {
    request.mockResolvedValueOnce(Response.json(future)).mockResolvedValueOnce(Response.json([today]))
    const result = await loadScannerEvents(1, today.event_id, client)
    expect(result).toMatchObject({ ok: true, selected: today, missingSelected: false })

    request.mockResolvedValueOnce(Response.json([today]))
    expect(await loadScannerEvents(1, 'EVT-CLOSED', client)).toMatchObject({
      ok: true, selected: null, missingSelected: true,
    })
  })

  it('does not discard a saved selection if a later page fails', async () => {
    request.mockResolvedValueOnce(Response.json(future))
      .mockResolvedValueOnce(Response.json({ message: 'Unavailable' }, { status: 403 }))
    expect(await loadScannerEvents(9, today.event_id, client)).toEqual({
      ok: false, error: 'Cannot load events. Reconnect and reload.',
    })
  })

  it('scopes recent scans to the event and to scanned_by for non-admins', async () => {
    request.mockImplementation(async () => Response.json([]))
    const nonAdmin = await loadRecentScans(2, 'EVT-1', 42, false, client)
    expect(nonAdmin).toEqual({ ok: true, rows: [] })
    const scope = { org_id: 'eq.2', event_id: 'eq.EVT-1' }
    expect(params(0)).toMatchObject({ ...scope, scanned_by: 'eq.42' })

    const admin = await loadRecentScans(2, 'EVT-1', 42, true, client)
    expect(admin).toEqual({ ok: true, rows: [] })
    expect(params(1)).toMatchObject(scope)
    expect(params(1).scanned_by).toBeUndefined()
  })
})
