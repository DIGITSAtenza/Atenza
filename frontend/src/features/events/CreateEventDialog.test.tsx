// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { manilaDate } from '../../lib/attendanceDate'
import EventsPage from '../../views/EventsPage'
import OfficerPage from '../../views/OfficerPage'

interface SaveResult {
  status: number
  data?: { event_id: string; created_by: number; org_id: number }
  error: { message: string } | null
}

const { auth, save, reload, invalidate, page } = vi.hoisted(() => ({
  page: vi.fn<(start: number, end: number) => Promise<{ data: object[]; error: null }>>(),
  auth: { profile: { id: 10, org_id: 7, is_admin: 1 }, roles: [] },
  save: vi.fn<(name: string, args: unknown) => Promise<SaveResult>>(),
  reload: vi.fn(),
  invalidate: vi.fn(),
}))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../components/AttendanceCases', () => ({ ReviewInbox: () => null }))
vi.mock('../dashboard/Attendance', () => ({ Attendance: () => null }))
vi.mock('../../lib/studentEvents', () => ({ invalidateStudentEvents: invalidate }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (name: string, args: unknown) => ({ single: () => save(name, args) }),
    from: (table: string) => {
      if (table === 'events') { reload() }
      const query = {
        select: () => query, order: () => query, eq: () => query,
        range: page,
        limit: async () => ({ data: [], count: 0, error: null }),
      }
      return query
    },
  },
}))

const success = { data: { event_id: 'EVT-1', created_by: 10, org_id: 7 }, error: null, status: 200 }
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.clearAllMocks()
  page.mockResolvedValue({ data: [], error: null })
  save.mockResolvedValue(success)
  auth.profile = { id: 10, org_id: 7, is_admin: 1 }
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

async function render(Page = EventsPage) {
  await act(async () => root.render(<MemoryRouter initialEntries={['/events?period=Past']}><Page /></MemoryRouter>))
}

function input(name: string) {
  const field = document.querySelector<HTMLInputElement>(`input[name="${name}"]`)
  if (!field) { throw new Error(`Missing ${name}`) }
  return field
}

async function enter(name: string, value: string) {
  const field = input(name)
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function click(selector: string) {
  const button = document.querySelector<HTMLElement>(selector)
  if (!button) { throw new Error(`Missing ${selector}`) }
  await act(async () => button.click())
}

const open = '.home-row .btn-primary, .btn-create-event'
const submit = 'dialog button[type=submit]'

it('keeps past and closed events in reports across pages while only showing open dates on the dashboard', async () => {
  const make = (id: number, status: string, date: string) => ({
    id, event_id: String(id), event_name: `Meeting ${id}`, event_date: date, status,
  })
  page.mockResolvedValueOnce({ data: [
    ...Array.from({ length: 199 }, (_, i) => make(i, 'cancelled', '2099-01-01')),
    make(199, 'active', manilaDate()),
  ], error: null }).mockResolvedValueOnce({ data: [
    make(200, 'upcoming', '2000-01-01'), make(201, 'completed', '1999-12-31'),
  ], error: null })
  await render(OfficerPage)
  expect(page).toHaveBeenLastCalledWith(200, 399)
  expect(document.querySelectorAll('.events-list .event-card')).toHaveLength(1)
  expect(document.querySelector('.events-list h3')?.textContent).toBe('Meeting 199')
  expect(document.querySelectorAll('#reportEventSelect option')).toHaveLength(203)
  expect(document.querySelector('#reportEventSelect')?.textContent).toContain('Meeting 201')
})

it.each([EventsPage, OfficerPage])('creates once from %s and refreshes the host after confirmation', async Page => {
  await render(Page)
  await click(open)
  expect(input('event_date').value).toBe(manilaDate())
  await enter('event_name', ' Assembly ')
  let confirm!: () => void
  save.mockImplementationOnce(() => new Promise(resolve => { confirm = () => resolve(success) }))
  const form = input('event_name').form
  await act(async () => {
    form?.requestSubmit()
    form?.requestSubmit()
  })
  expect(save).toHaveBeenCalledExactlyOnceWith('create_event', expect.objectContaining({
    p_event_name: 'Assembly', p_has_am: true, p_has_pm: false,
  }))
  expect(document.querySelector(submit)?.hasAttribute('disabled')).toBe(true)
  expect(invalidate).not.toHaveBeenCalled()
  expect(reload).toHaveBeenCalledTimes(1)
  await act(async () => confirm())
  expect(invalidate).toHaveBeenCalledTimes(1)
  expect(reload).toHaveBeenCalledTimes(2)
  expect(document.querySelector('dialog')).toBeNull()
  if (Page === EventsPage) {
    expect(document.querySelector('.home-filters [aria-pressed=true]')?.textContent).toBe('All')
  } else {
    expect(document.body.textContent).toContain('Event created.')
  }
  await click(open)
  expect(input('event_name').value).toBe('')
})

it('keeps edits through dismissal and session toggles, isolates drafts by account and organization', async () => {
  await render()
  await click(open)
  await enter('event_name', 'First draft')
  await enter('am_timein_start', '07:30')
  await click('[name=has_am]')
  await click('dialog .close')
  await click(open)
  expect(input('event_name').value).toBe('First draft')
  await click('[name=has_am]')
  expect(input('am_timein_start').value).toBe('07:30')
  auth.profile = { ...auth.profile, org_id: 8 }
  await render()
  expect(input('event_name').value).toBe('')
  await enter('event_name', 'Second draft')
  auth.profile = { ...auth.profile, id: 11 }
  await render()
  expect(input('event_name').value).toBe('')
})

it('ignores a late confirmation after switching organizations and clears the draft on sign-out', async () => {
  await render()
  await click(open)
  await enter('event_name', 'First organization')
  let confirm!: () => void
  save.mockImplementationOnce(() => new Promise(resolve => { confirm = () => resolve(success) }))
  await click(submit)
  auth.profile = { ...auth.profile, org_id: 8 }
  await render()
  await enter('event_name', 'Second organization')
  await act(async () => confirm())
  expect(input('event_name').value).toBe('Second organization')
  expect(reload).toHaveBeenCalledTimes(2)

  // The route guard unmounts protected pages on sign-out.
  await act(async () => root.render(null))
  await render()
  await click(open)
  expect(input('event_name').value).toBe('')
})

it('focuses the first invalid input and never replaces an intentionally cleared time', async () => {
  await render()
  await click(open)
  await enter('am_timein_start', '')
  await click(submit)
  expect(document.activeElement).toBe(input('event_name'))
  await enter('event_name', 'Assembly')
  await click(submit)
  expect(document.activeElement).toBe(input('am_timein_start'))
  expect(input('am_timein_start').getAttribute('aria-invalid')).toBe('true')
  await click('[name=has_am]')
  await click(submit)
  expect(document.activeElement).toBe(input('has_am'))
  expect(save).not.toHaveBeenCalled()
})

it('preserves the draft through rejection, connection loss and an unconfirmed response', async () => {
  await render(OfficerPage)
  await click(open)
  await enter('event_name', 'Assembly')
  save.mockResolvedValueOnce({ error: { message: 'Rejected' }, status: 400 })
    .mockRejectedValueOnce(new Error('Network unavailable'))
    .mockResolvedValueOnce({ ...success, data: { ...success.data, org_id: 9 } })
  for (const message of ['Rejected', 'Check the events list', 'Check the events list']) {
    await click(submit)
    expect(document.querySelector('dialog [role=alert]')?.textContent).toContain(message)
    expect(input('event_name').value).toBe('Assembly')
    expect(invalidate).not.toHaveBeenCalled()
  }
  await click(submit)
  expect(invalidate).toHaveBeenCalledTimes(1)
})
