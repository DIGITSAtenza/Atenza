// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EventActions from './EventActions'
import { notifyOrgFeedInvalidation } from '../../lib/orgFeed'
import { isUpcomingEvent } from './lifecycle'

const { rpc, invalidate } = vi.hoisted(() => ({ rpc: vi.fn(), invalidate: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../../lib/studentEvents', () => ({ invalidateStudentEvents: invalidate }))
vi.mock('../../lib/orgFeed', () => ({ notifyOrgFeedInvalidation: vi.fn() }))

const event = { event_id: 'EVT-1', event_name: 'Assembly', event_date: '2026-12-28', status: 'upcoming' }
const confirmed = { data: { event_id: 'EVT-1', org_id: 7, status: 'cancelled' }, error: null }
let root: Root
const refresh = vi.fn<(message?: string) => void>()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-28T04:00:00Z'))
  vi.clearAllMocks()
  rpc.mockReturnValue({ single: vi.fn().mockResolvedValue(confirmed) })
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function render(props = { event, orgId: 7, onRefresh: refresh }) {
  await act(async () => root.render(<EventActions {...props} />))
}

async function click(label: string) {
  const button = [...document.querySelectorAll('button')].find(node => node.textContent?.trim() === label)
  if (!button) { throw new Error(`Missing button: ${label}`) }
  await act(async () => button.click())
}

it('treats today and future upcoming, active, and null legacy statuses as upcoming', () => {
  expect(isUpcomingEvent({ event_date: '2026-12-28', status: 'upcoming' }, '2026-12-28')).toBe(true)
  expect(isUpcomingEvent({ event_date: '2026-12-29', status: 'active' }, '2026-12-28')).toBe(true)
  expect(isUpcomingEvent({ event_date: '2026-12-29', status: null }, '2026-12-28')).toBe(true)
  expect(isUpcomingEvent({ event_date: '2026-12-27', status: null }, '2026-12-28')).toBe(false)
  expect(isUpcomingEvent({ event_date: '2026-12-29', status: 'completed' }, '2026-12-28')).toBe(false)
})

it('offers only valid actions for each state and date', async () => {
  await render()
  expect(document.body.textContent).toContain('Start event')
  expect(document.body.textContent).toContain('Complete event')
  expect(document.body.textContent).toContain('Cancel event')
  await render({ event: { ...event, event_date: '2026-12-29' }, orgId: 7, onRefresh: refresh })
  expect(document.body.textContent).not.toContain('Start event')
  await render({ event: { ...event, status: 'active' }, orgId: 7, onRefresh: refresh })
  expect(document.body.textContent).not.toContain('Start event')
  expect(document.body.textContent).toContain('Cancel event')
  await render({ event: { ...event, status: 'cancelled' }, orgId: 7, onRefresh: refresh })
  expect(document.body.textContent).toContain('Restore event')
  await render({ event: { ...event, status: 'completed' }, orgId: 7, onRefresh: refresh })
  expect(document.body.textContent).toContain('Reopen event')
  await click('Reopen event')
  await click('Confirm')
  expect(rpc).not.toHaveBeenCalled()
  await click('Back')
  expect(document.body.textContent).not.toContain('Cancel event')
  await render({ event: { ...event, status: 'upcoming', event_date: '2026-12-27' }, orgId: 7, onRefresh: refresh })
  expect(document.body.textContent).toContain('Complete event')
  expect(document.body.textContent).not.toContain('Start event')
})

it('requires a trimmed reason, prevents concurrent requests, then invalidates and refreshes on confirmation', async () => {
  await render()
  await click('Cancel event')
  await click('Confirm')
  expect(document.querySelector('[role=alert]')?.textContent).toContain('Enter a reason')
  expect(rpc).not.toHaveBeenCalled()

  const resolve = vi.fn()
  let finish!: (value: typeof confirmed) => void
  resolve.mockImplementation(() => new Promise<typeof confirmed>(r => { finish = r }))
  rpc.mockReturnValue({ single: resolve })
  const textarea = document.querySelector('textarea')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(textarea, '  Weather alert  ')
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    document.querySelector('form')?.requestSubmit()
    document.querySelector('form')?.requestSubmit()
  })
  expect(rpc).toHaveBeenCalledExactlyOnceWith('transition_event', {
    p_org: 7, p_event_id: 'EVT-1', p_expected_status: 'upcoming', p_status: 'cancelled', p_reason: 'Weather alert',
  })
  expect(document.querySelector('button[type=submit]')?.hasAttribute('disabled')).toBe(true)
  await act(async () => finish(confirmed))
  expect(invalidate).toHaveBeenCalledOnce()
  expect(notifyOrgFeedInvalidation).toHaveBeenCalledOnce()
  expect(refresh).toHaveBeenCalledOnce()
  expect(document.querySelector('dialog')).toBeNull()
})

it.each([
  { data: null, error: { message: 'Permission denied' } },
  { data: { event_id: 'EVT-1', org_id: 7, status: 'upcoming' }, error: null },
  { data: { event_id: 'EVT-2', org_id: 7, status: 'cancelled' }, error: null },
])('keeps the modal open and explains an unconfirmed transition', async result => {
  rpc.mockReturnValue({ single: vi.fn().mockResolvedValue(result) })
  await render()
  await click('Cancel event')
  const textarea = document.querySelector('textarea')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(textarea, 'Reason')
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('Confirm')
  expect(document.querySelector('[role=alert]')?.textContent).toMatch(/Refresh/)
  expect(document.querySelector('dialog')).not.toBeNull()
  expect(invalidate).not.toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
})

it('refreshes a conflicting status and explains why the action was stopped', async () => {
  rpc.mockReturnValue({ single: vi.fn().mockResolvedValue({ error: { code: '40001', message: 'Conflict' } }) })
  await render()
  await click('Complete event')
  expect(document.querySelector('textarea')).toBeNull()
  await click('Confirm')
  expect(refresh).toHaveBeenCalledWith(expect.stringContaining('Another administrator'))
  expect(document.querySelector('dialog')).toBeNull()
})
