import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { UserProfile } from '../lib/types'

interface MockAuthState {
  session: { user: { id: string } } | null
  loading: boolean
  profileUnavailable: boolean
  profile: UserProfile | null
  roles: string[]
}

const mockUseAuth = vi.fn<() => MockAuthState>()

vi.mock('../context/AuthContext', () => ({
  useAuth: (): MockAuthState => mockUseAuth(),
}))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<object>()
  return {
    ...actual,
    Navigate: ({ to }: { to: string }) => createElement('div', { 'data-redirect': to }, `REDIRECT:${to}`),
  }
})

const { default: RouteGuard, ManagementGuard } = await import('./RouteGuard')

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 10,
    student_id: '2400123',
    last_name: 'Reyes',
    first_name: 'Mia',
    middle_initial: null,
    section: 'AI21',
    year_level: '2nd Year',
    gender: 'Female',
    date_of_birth: null,
    email: 'mia@lnu.edu.ph',
    contact: null,
    photo: null,
    password_hash: null,
    is_verified: 1,
    is_active: 1,
    is_admin: 0,
    is_super_admin: false,
    email_verification_token: null,
    email_verified_at: null,
    auth_user_id: 'auth-10',
    org_id: 1,
    created_at: null,
    updated_at: null,
    ...overrides,
  }
}

function renderOfficerRoute(): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/officer'] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/', element: createElement('div', null, 'HOME_PAGE') }),
        createElement(Route, { path: '/scan', element: createElement('div', null, 'SCAN_PAGE') }),
        createElement(Route, { path: '/login', element: createElement('div', null, 'LOGIN_PAGE') }),
        createElement(Route, {
          path: '/officer',
          element: createElement(ManagementGuard, null, createElement('div', null, 'MANAGEMENT_CENTER')),
        }),
      ),
    ),
  )
}

describe('ManagementGuard on /officer', () => {
  it('redirects Class and Year Representatives away from Management Center', () => {
    for (const roles of [['Class Representative'], ['Year Representative']]) {
      mockUseAuth.mockReturnValue({
        session: { user: { id: 'auth-10' } },
        loading: false,
        profileUnavailable: false,
        profile: makeProfile(),
        roles,
      })
      const html = renderOfficerRoute()
      expect(html).not.toContain('MANAGEMENT_CENTER')
    }
  })

  it('blocks plain students from Management Center', () => {
    mockUseAuth.mockReturnValue({
      session: { user: { id: 'auth-10' } },
      loading: false,
      profileUnavailable: false,
      profile: makeProfile(),
      roles: [],
    })
    expect(renderOfficerRoute()).not.toContain('MANAGEMENT_CENTER')
  })

  it('allows DIGITS officers and admins into Management Center', () => {
    mockUseAuth.mockReturnValue({
      session: { user: { id: 'auth-10' } },
      loading: false,
      profileUnavailable: false,
      profile: makeProfile(),
      roles: ['Secretary'],
    })
    expect(renderOfficerRoute()).toContain('MANAGEMENT_CENTER')

    mockUseAuth.mockReturnValue({
      session: { user: { id: 'auth-10' } },
      loading: false,
      profileUnavailable: false,
      profile: makeProfile({ is_admin: 1 }),
      roles: [],
    })
    expect(renderOfficerRoute()).toContain('MANAGEMENT_CENTER')
  })
})

describe('/dashboard-picker retirement', () => {
  it('redirects signed-in users from /dashboard-picker to /', () => {
    mockUseAuth.mockReturnValue({
      session: { user: { id: 'auth-10' } },
      loading: false,
      profileUnavailable: false,
      profile: makeProfile(),
      roles: ['Secretary'],
    })
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/dashboard-picker'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/', element: createElement('div', null, 'HOME_PAGE') }),
          createElement(Route, {
            path: '/dashboard-picker',
            element: createElement(RouteGuard, null, createElement(Navigate, { to: '/', replace: true })),
          }),
        ),
      ),
    )
    expect(html).toContain('data-redirect="/"')
  })
})
