import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Trash2, X } from 'lucide-react'
import Modal from '../../components/Modal'
import type { UserProfile } from '../../lib/types'
import { ALL_OFFICER_ROLES, YEAR_LEVELS } from '../../lib/types'
import TableViewport from '../../components/TableViewport'
import { YEAR_ORDER } from './types'
import type { RecordSet } from './types'

interface AdminOfficersSectionProps {
  records: RecordSet
  rolesByUser: Map<number, string[]>
  onAssign: (user: UserProfile, role: string) => Promise<void>
  onRemove: (user: UserProfile, role: string) => Promise<void>
  onDelete: (user: UserProfile) => Promise<void>
  onDeleteAllRoles: () => Promise<void>
  onDeleteAllMembers: () => Promise<void>
}

export function AdminOfficersSection({
  records,
  rolesByUser,
  onAssign,
  onRemove,
  onDelete,
  onDeleteAllRoles,
  onDeleteAllMembers,
}: AdminOfficersSectionProps) {
  const [query, setQuery] = useState('')
  const [year, setYear] = useState('all')
  const [modalUser, setModalUser] = useState<UserProfile | null>(null)
  const [modalCurrentRole, setModalCurrentRole] = useState('')
  const [modalRole, setModalRole] = useState('')

  const officers = useMemo(
    () =>
      records.users
        .filter((user) => user.is_admin !== 1)
        .sort(
          (a, b) =>
            (YEAR_ORDER[a.year_level] ?? 9) - (YEAR_ORDER[b.year_level] ?? 9) ||
            (a.section ?? '').localeCompare(b.section ?? '') ||
            (a.last_name ?? '').localeCompare(b.last_name ?? ''),
        ),
    [records.users],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return officers.filter((user) => {
      if (year !== 'all' && user.year_level !== year) {
        return false
      }
      if (!q) {
        return true
      }
      return `${user.last_name} ${user.first_name} ${user.student_id}`.toLowerCase().includes(q)
    })
  }, [officers, query, year])

  function openAssign(user: UserProfile) {
    const current = (rolesByUser.get(user.id) ?? [])[0] ?? ''
    setModalUser(user)
    setModalCurrentRole(current)
    setModalRole('')
  }

  function closeModal() {
    setModalUser(null)
    setModalCurrentRole('')
    setModalRole('')
  }

  async function submitAssign() {
    if (!modalUser || !modalRole) {
      return
    }
    const target = modalUser
    const role = modalRole
    closeModal()
    await onAssign(target, role)
  }

  return (
    <div className="admin-container campus-task campus-management">
      <div className="admin-header">
        <div>
          <h1>Manage officers</h1>
          <p className="welcome-sub">Assign and remove officer roles</p>
        </div>
        <div className="admin-header-actions">
          <Link to="/admin" className="btn btn-secondary">
            <ArrowLeft aria-hidden="true" />
            Back to Admin Panel
          </Link>
        </div>
      </div>

      <div className="admin-section admin-users-panel">
        <div className="section-header">
          <h2>All Users</h2>
          <div className="section-actions">
            <input
              type="search"
              aria-label="Search users"
              placeholder="Search users…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div
          className="year-tabs"
          role="tablist"
          aria-label="Filter by year level"
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}
        >
          {['all', ...YEAR_LEVELS].map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={year === item}
              className={`year-tab ${year === item ? 'active' : ''}`}
              onClick={() => setYear(item)}
            >
              {item === 'all' ? 'All' : item}
            </button>
          ))}
          <span className="small muted" style={{ marginLeft: 'auto', alignSelf: 'center' }}>
            {visible.length} shown{year !== 'all' ? ` • ${year}` : ''}
          </span>
        </div>

        <TableViewport label="Users and officer roles">
          <table className="admin-table roster-table">
            <thead>
              <tr>
                <th>Student ID</th>
                <th>Name</th>
                <th>Section</th>
                <th>Year</th>
                <th>Current Roles</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((user) => {
                const myRoles = rolesByUser.get(user.id) ?? []
                const currentRole = myRoles[0] ?? ''
                return (
                  <tr key={user.id}>
                    <td data-label="Student ID">
                      <strong>{user.student_id}</strong>
                    </td>
                    <td data-label="Name">
                      {user.last_name}, {user.first_name}
                    </td>
                    <td data-label="Section">{user.section}</td>
                    <td data-label="Year">{user.year_level}</td>
                    <td data-label="Roles">
                      {myRoles.length > 0 ? (
                        <span className="role-badges">
                          {myRoles.map((role) => (
                            <span key={role} className="role-badge">
                              {role}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="text-muted">No roles</span>
                      )}
                    </td>
                    <td data-label="Status">
                      {user.is_active === 1 ? (
                        <span className="status-badge status-active">Active</span>
                      ) : (
                        <span className="status-badge status-inactive">Inactive</span>
                      )}
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => openAssign(user)}>
                          {currentRole ? 'Change Role' : 'Assign Role'}
                        </button>
                        {currentRole && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => void onRemove(user, currentRole)}
                          >
                            Remove Role
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ color: 'var(--maroon)', borderColor: 'rgba(128,0,32,.22)' }}
                          title="Delete user — removes attendance & roles"
                          onClick={() => void onDelete(user)}
                        >
                          <Trash2 aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </TableViewport>
      </div>

      <details className="task-paper">
        <summary>Bulk removal</summary>
        <p className="small muted">Removing roles affects every officer. Deleting members also removes their attendance records and keeps administrator accounts.</p>
        <div className="admin-header-actions">
          <button type="button" className="btn btn-danger" onClick={() => void onDeleteAllRoles()}>
            <Trash2 aria-hidden="true" />
            Delete all roles
          </button>
          <button type="button" className="btn btn-danger" onClick={() => void onDeleteAllMembers()}>
            <Trash2 aria-hidden="true" />
            Delete all members
          </button>
        </div>
      </details>

      {modalUser && (
        <Modal titleId="roleModalTitle" dismiss={closeModal}>
          <div className="modal-content">
            <div className="modal-head">
              <h2 id="roleModalTitle">{modalCurrentRole ? 'Change officer role' : 'Assign officer role'}</h2>
              <button type="button" className="close" aria-label="Close" onClick={closeModal}>
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="modal-body">
              <p>
                <strong>User:</strong> {modalUser.last_name}, {modalUser.first_name}
              </p>
              <p>
                <strong>Student ID:</strong> {modalUser.student_id}
              </p>
              {modalCurrentRole && <p className="small muted">Current role: {modalCurrentRole}</p>}
              <div className="form-group">
                <label htmlFor="roleSelect">Select Role</label>
                <select
                  id="roleSelect"
                  className="form-control"
                  value={modalRole}
                  onChange={(e) => setModalRole(e.target.value)}
                >
                  <option value="">-- Select Role --</option>
                  {ALL_OFFICER_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void submitAssign()}
                  disabled={!modalRole}
                >
                  Assign Role
                </button>
                <button type="button" className="btn btn-secondary" onClick={closeModal}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
