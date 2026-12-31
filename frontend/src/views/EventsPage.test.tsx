// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EventsPage from './EventsPage'
import type { UserProfile } from '../lib/types'

const { useAuthMock, loadManagementEventsMock, studentEventsMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  loadManagementEventsMock: vi.fn(),
  studentEventsMock: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({ useAuth: useAuthMock }))
vi.mock('../features/events/management', () => ({ loadManagementEvents: loadManagementEventsMock }))
vi.mock('../lib/studentEvents', () => ({ studentEvents: studentEventsMock }))
vi.mock('../features/dashboard/Attendance', () => ({
  Attendance: ({ total }: { total: number | null }) => <div data-testid="attendance-total">{String(total)}</div>,
}))
vi.mock('../features/events/CreateEventDialog', () => ({ default: () => null }))

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 42,
    student_id: '2026001',
    last_name: 'Reyes',
    first_name: 'Ana',
    middle_initial: 'B',
    section: 'BSIT-2A',
    year_level: '2nd Year',
    gender: 'Female',
    date_of_birth: null,
    email: 'ana@digits.edu.ph',
    contact: null,
    photo: null,
    password_hash: null,
    is_verified: 1,
    is_active: 1,
    is_admin: 0,
    is_super_admin: false,
    email_verification_token: null,
    email_verified_at: null,
    auth_user_id: 'auth-42',
    org_id: 1,
    created_at: null,
    updated_at: null,
    ...overrides,
  }
}

const sampleEvent = {
  id: 1,
  org_id: 1,
  event_id: 'EVT-20990101-001',
  event_name: 'DIGITS Campus Summit',
  event_date: '2099-01-01',
  status: 'upcoming',
  description: 'Annual summit',
  venue: 'Main Gym',
  has_am_session: 1,
  has_pm_session: 1,
  am_timein_start: '08:00',
  am_timein_cutoff: '09:00',
  pm_timein_start: '13:00',
  pm_timein_cutoff: '14:00',
}

let node: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  useAuthMock.mockReset()
  loadManagementEventsMock.mockReset()
  studentEventsMock.mockReset()
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})

afterEach(() => {
  act(() => root.unmount())
  node.remove()
  vi.unstubAllGlobals()
})

describe('EventsPage feed routing', () => {
  it('loads regular students through the cached studentEvents feed instead of direct management queries', async () => {
    const profile = makeProfile()
    useAuthMock.mockReturnValue({ profile, roles: [] })
    studentEventsMock.mockResolvedValue({ data: [sampleEvent], count: 215, error: null })

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/events?period=All']}>
          <EventsPage />
        </MemoryRouter>,
      )
    })

    expect(studentEventsMock).toHaveBeenCalledTimes(1)
    expect(studentEventsMock).toHaveBeenCalledWith(profile, { fresh: false })
    expect(loadManagementEventsMock).not.toHaveBeenCalled()
    expect(node.textContent).toContain('DIGITS Campus Summit')
    expect(node.querySelector('[data-testid="attendance-total"]')?.textContent).toBe('215')
  })

  it('requests a fresh student feed on retry after a rejected org-feed call', async () => {
    const profile = makeProfile()
    useAuthMock.mockReturnValue({ profile, roles: [] })
    studentEventsMock
      .mockRejectedValueOnce(new Error('Forbidden'))
      .mockResolvedValueOnce({ data: [sampleEvent], count: 1, error: null })

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/events?period=All']}>
          <EventsPage />
        </MemoryRouter>,
      )
    })

    expect(node.textContent).toContain('Couldn’t load events.')
    const retryBtn = Array.from(node.querySelectorAll('button')).find((b) => b.textContent === 'Retry')
    expect(retryBtn).toBeDefined()

    await act(async () => {
      retryBtn?.click()
    })

    expect(studentEventsMock).toHaveBeenCalledTimes(2)
    expect(studentEventsMock).toHaveBeenLastCalledWith(profile, { fresh: true })
    expect(node.textContent).toContain('DIGITS Campus Summit')
  })

  it('keeps officers and admins on live loadManagementEvents', async () => {
    const officerProfile = makeProfile({ id: 7, is_admin: 0 })
    useAuthMock.mockReturnValue({ profile: officerProfile, roles: ['Secretary'] })
    loadManagementEventsMock.mockResolvedValue({ data: [sampleEvent], error: null })

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/events?period=All']}>
          <EventsPage />
        </MemoryRouter>,
      )
    })

    expect(loadManagementEventsMock).toHaveBeenCalledTimes(1)
    expect(loadManagementEventsMock).toHaveBeenCalledWith(1)
    expect(studentEventsMock).not.toHaveBeenCalled()
    expect(node.textContent).toContain('DIGITS Campus Summit')
  })
})
