import { describe, it, expect } from 'vitest'
import {
  isAdmin,
  canAccessAdminPanel,
  isOfficer,
  canCreateEvents,
  canPostAnnouncements,
  isRepresentativeOnly,
  canUseOfficerTools,
  managementRedirect,
} from './types'
import type { UserProfile } from './types'

function makeProfile(is_admin: number): UserProfile {
  return {
    id: 1,
    student_id: '2026001',
    last_name: 'Test',
    first_name: 'User',
    middle_initial: null,
    section: 'AI21',
    year_level: '2nd Year',
    gender: 'Prefer not to say',
    date_of_birth: null,
    email: 'user@digits.edu.ph',
    contact: null,
    photo: null,
    password_hash: null,
    is_verified: 1,
    is_active: 1,
    is_admin,
    is_super_admin: false,
    email_verification_token: null,
    email_verified_at: null,
    auth_user_id: 'uid-1',
    org_id: 1,
    created_at: null,
    updated_at: null,
  }
}

const adminProfile = makeProfile(1)
const studentProfile = makeProfile(0)

describe('role helpers', () => {
  it('isAdmin reflects is_admin flag', () => {
    expect(isAdmin(adminProfile)).toBe(true)
    expect(isAdmin(studentProfile)).toBe(false)
    expect(isAdmin(null)).toBe(false)
  })

  it('canAccessAdminPanel: admin or admin-tier role', () => {
    expect(canAccessAdminPanel(adminProfile, [])).toBe(true)
    expect(canAccessAdminPanel(studentProfile, ['President'])).toBe(true)
    expect(canAccessAdminPanel(studentProfile, ['Secretary'])).toBe(false)
    expect(canAccessAdminPanel(studentProfile, [])).toBe(false)
  })

  it('canCreateEvents mirrors admin panel access', () => {
    expect(canCreateEvents(studentProfile, ['PIO'])).toBe(true)
    expect(canCreateEvents(studentProfile, ['Secretary'])).toBe(false)
  })

  it('canPostAnnouncements excludes Year/Class reps and non-officers', () => {
    expect(canPostAnnouncements(studentProfile, ['Secretary'])).toBe(true)
    expect(canPostAnnouncements(studentProfile, ['Year Representative'])).toBe(false)
    expect(canPostAnnouncements(studentProfile, ['Class Representative'])).toBe(false)
    expect(canPostAnnouncements(studentProfile, [])).toBe(false)
  })

  it('canUseOfficerTools covers admin-tier and officer-tier only', () => {
    expect(canUseOfficerTools(studentProfile, ['Auditor'])).toBe(true)
    expect(canUseOfficerTools(studentProfile, ['Year Representative'])).toBe(false)
  })

  it('isRepresentativeOnly requires only rep roles', () => {
    expect(isRepresentativeOnly(studentProfile, ['Class Representative'])).toBe(true)
    expect(isRepresentativeOnly(studentProfile, ['Class Representative', 'Secretary'])).toBe(false)
    expect(isRepresentativeOnly(adminProfile, ['Class Representative'])).toBe(false)
  })

  it('isOfficer true when any role present', () => {
    expect(isOfficer([])).toBe(false)
    expect(isOfficer(['Secretary'])).toBe(true)
  })

  it('managementRedirect routes representatives to /scan, students to /, and allows officers/admins', () => {
    expect(managementRedirect(studentProfile, ['Class Representative'])).toBe('/scan')
    expect(managementRedirect(studentProfile, ['Year Representative'])).toBe('/scan')
    expect(managementRedirect(studentProfile, ['Class Representative', 'Year Representative'])).toBe('/scan')
    expect(managementRedirect(studentProfile, [])).toBe('/')
    expect(managementRedirect(null, [])).toBe('/')
    expect(managementRedirect(studentProfile, ['Secretary'])).toBeNull()
    expect(managementRedirect(studentProfile, ['Treasurer'])).toBeNull()
    expect(managementRedirect(studentProfile, ['President'])).toBeNull()
    expect(managementRedirect(studentProfile, ['Class Representative', 'Secretary'])).toBeNull()
    expect(managementRedirect(adminProfile, [])).toBeNull()
    expect(managementRedirect(adminProfile, ['Class Representative'])).toBeNull()
  })
})
