import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Link2, Trash2, Users } from 'lucide-react'
import type { UserProfile } from '../../lib/types'
import { YEAR_LEVELS } from '../../lib/types'
import { tableWrap } from '../../lib/ui'
import { sortUsers, userInitials, userStatusLabel } from './types'

interface AdminMembersSectionProps {
  users: UserProfile[]
  unverified: UserProfile[]
  rolesByUser: Map<number, string[]>
  onVerify: (user: UserProfile) => Promise<void>
  onToggle: (user: UserProfile) => Promise<void>
  onDelete: (user: UserProfile) => Promise<void>
  onDeleteMany: (users: UserProfile[]) => Promise<void>
  onFlash: (kind: 'ok' | 'err', text: string) => void
}

export function AdminMembersSection({
  users,
  unverified,
  rolesByUser,
  onVerify,
  onToggle,
  onDelete,
  onDeleteMany,
  onFlash,
}: AdminMembersSectionProps) {
  const [query, setQuery] = useState('')
  const [year, setYear] = useState('')
  const [section, setSection] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())

  const sections = useMemo(() => {
    const set = new Set<string>()
    for (const user of users) {
      if (user.section) {
        set.add(user.section)
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [users])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return users
      .filter((user) => {
        if (year && user.year_level !== year) {
          return false
        }
        if (section && user.section !== section) {
          return false
        }
        if (!q) {
          return true
        }
        return `${user.student_id} ${user.last_name} ${user.first_name} ${user.section}`
          .toLowerCase()
          .includes(q)
      })
      .sort(sortUsers)
  }, [users, query, year, section])

  const selectable = filtered.filter((user) => user.is_admin !== 1)
  const allSelected = selectable.length > 0 && selectable.every((user) => selected.has(user.id))
  const selectedUsers = filtered.filter((user) => selected.has(user.id))

  function toggleSelect(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allSelected) {
        for (const user of selectable) {
          next.delete(user.id)
        }
      } else {
        for (const user of selectable) {
          next.add(user.id)
        }
      }
      return next
    })
  }

  return (
    <>
      {unverified.length > 0 && (
        <section id="pending-members" className="admin-section" aria-label="Pending email verification">
          <div className="section-header">
            <h2>Pending email verification</h2>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="badge badge-warning">{unverified.length} to verify</span>
            </div>
          </div>
          <p className="small muted" style={{ marginBottom: 8 }}>
            Approve an account to skip email proof, or copy the legacy verification link when one is on file.
          </p>
          <div
            className={`table-responsive ${tableWrap}`}
            role="region"
            aria-label="Pending member verifications"
            tabIndex={0}
          >
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Student ID</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Registered</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {unverified.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong style={{ color: 'var(--maroon-900)' }}>{user.student_id}</strong>
                    </td>
                    <td>
                      {user.last_name}, {user.first_name}
                    </td>
                    <td className="small muted">{user.email || '—'}</td>
                    <td className="small">{(user.created_at ?? '').slice(0, 10)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {user.email_verification_token && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            title="Copy verification link"
                            onClick={() => {
                              const verificationUrl = `${window.location.origin}/login`
                              void navigator.clipboard?.writeText(verificationUrl)
                              onFlash('ok', 'Verification link copied to clipboard.')
                            }}
                          >
                            <Link2 aria-hidden="true" />
                            Copy Link
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => void onVerify(user)}
                        >
                          <Check aria-hidden="true" />
                          Verify Now
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section id="members" className="admin-section admin-users-panel" aria-label="Recent users">
        <div className="section-header">
          <h2>Recent users</h2>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge badge-muted">{filtered.length} shown</span>
            <span className="small muted">sorted by Year Level → Section → Name</span>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              style={{ marginLeft: 8 }}
              onClick={() => void onDeleteMany(selectedUsers)}
              disabled={selectedUsers.length === 0}
            >
              <Trash2 aria-hidden="true" />
              Delete Selected ({selectedUsers.length})
            </button>
            <Link to="/admin/officers" className="btn btn-sm btn-ghost" style={{ marginLeft: 8 }}>
              Manage All
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input
            type="text"
            aria-label="Search users"
            placeholder="Search ID, name, or section…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: 1, minWidth: 200 }}
          />
          <select aria-label="Filter by year level" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">All years</option>
            {YEAR_LEVELS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select aria-label="Filter by section" value={section} onChange={(e) => setSection(e.target.value)}>
            <option value="">All sections</option>
            {sections.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Users aria-hidden="true" />
            </div>
            <p>
              <strong>No users yet</strong>
              <br />
              Recent registrations will appear here.
            </p>
          </div>
        ) : (
          <div
            className={`table-responsive ${tableWrap}`}
            role="region"
            aria-label="Organization members"
            tabIndex={0}
          >
            <table className="admin-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all users"
                      checked={allSelected}
                      onChange={toggleAll}
                    />
                  </th>
                  <th>Student ID</th>
                  <th>Name</th>
                  <th>Section</th>
                  <th>Year Level</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => {
                  const userRoles = rolesByUser.get(user.id) ?? []
                  const status = userStatusLabel(user)
                  return (
                    <tr key={user.id}>
                      <td>
                        {user.is_admin !== 1 && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${user.student_id}`}
                            checked={selected.has(user.id)}
                            onChange={() => toggleSelect(user.id)}
                          />
                        )}
                      </td>
                      <td>
                        <strong style={{ color: 'var(--maroon-900)' }}>{user.student_id}</strong>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: '50%',
                              background: 'var(--maroon-soft)',
                              color: 'var(--maroon)',
                              display: 'grid',
                              placeItems: 'center',
                              fontWeight: 800,
                              fontSize: 11,
                              border: '1px solid rgba(128, 0, 32, 0.12)',
                              flexShrink: 0,
                            }}
                          >
                            {userInitials(user)}
                          </span>
                          <span>
                            {user.last_name}, {user.first_name}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="session-pill">{user.section}</span>
                      </td>
                      <td>
                        <span className="badge badge-muted" style={{ textTransform: 'none', letterSpacing: 0 }}>
                          {user.year_level}
                        </span>
                      </td>
                      <td>
                        {userRoles.length > 0 ? (
                          <span className="role-badges">
                            {userRoles.map((role) => (
                              <span key={role} className="role-badge">
                                {role}
                              </span>
                            ))}
                          </span>
                        ) : user.is_admin === 1 ? (
                          <span className="badge badge-admin">Admin</span>
                        ) : (
                          <span className="badge badge-student">Student</span>
                        )}
                      </td>
                      <td>
                        <span className={`status-badge ${status.cls}`}>{status.text}</span>
                        {user.is_active === 1 && user.is_verified !== 1 && (
                          <span className="status-badge status-inactive" style={{ marginLeft: 4 }}>
                            Unverified
                          </span>
                        )}
                      </td>
                      <td>
                        {user.is_admin !== 1 ? (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {user.is_verified !== 1 && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                title="Approve account (skips email confirmation)"
                                onClick={() => void onVerify(user)}
                              >
                                <Check aria-hidden="true" />
                                Approve
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              style={{ color: '#7a1a1a', borderColor: '#f5c6cb' }}
                              title={user.is_active === 1 ? 'Disable account' : 'Enable account'}
                              onClick={() => void onToggle(user)}
                            >
                              {user.is_active === 1 ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              style={{ color: '#7a1a1a', borderColor: '#f5c6cb' }}
                              title="Delete user"
                              onClick={() => void onDelete(user)}
                            >
                              <Trash2 aria-hidden="true" />
                              Delete
                            </button>
                          </div>
                        ) : (
                          <span className="small muted">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="small muted" style={{ marginTop: 8 }}>
          Accounts without a Supabase login (pre-imported profiles) are still listed and can be claimed on
          registration.
        </p>
      </section>
    </>
  )
}
