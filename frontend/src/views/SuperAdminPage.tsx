import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, Lock } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import TableViewport from '../components/TableViewport'
import { isSuperAdmin } from '../lib/types'
import { useOrganizations } from '../features/organizations/administration'

export default function SuperAdminPage() {
  const { profile } = useAuth()
  const superAdmin = isSuperAdmin(profile)

  if (!superAdmin) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon"><Lock aria-hidden="true" /></div>
        <p>
          <strong>Super admin only</strong>
          <br />
          This console is restricted to platform super admins.
        </p>
      </div>
    )
  }

  return <OrganizationList key={profile?.id} />
}

function OrganizationList() {
  const {orgs,loading,disabled,feedback,toggleActive,create}=useOrganizations(null)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')

  function createOrg(e:React.FormEvent) {
    e.preventDefault()
    void create(name,slug,()=>{setName('');setSlug('')})
  }

  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Organizations</h1>
          <p className="welcome-sub">Provision organizations, admins and members</p>
        </div>
        <div className="header-actions">
          <Link to="/super-admin/readiness" className="btn btn-ghost">Database readiness</Link>
          <Link to="/" className="btn btn-ghost">← Back</Link>
        </div>
      </section>

      {feedback}

      <section className="task-paper">
        <div className="section-header">
          <h2>Create Organization</h2>
        </div>
        <form className="prov-form" onSubmit={(e) => { void createOrg(e) }}>
          <div className="form-row">
            <label htmlFor="org-name">Name</label>
            <input
              id="org-name"
              type="text"
              required
              placeholder="e.g. Junior Philippine Society"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="form-row">
            <label htmlFor="org-slug">Slug <span className="muted small">(optional)</span></label>
            <input
              id="org-slug"
              type="text"
              placeholder="auto from name"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={disabled}>Create Organization</button>
        </form>
      </section>

      <section className="task-paper">
        <div className="section-header">
          <h2>All Organizations</h2>
          <span className="badge badge-muted">{orgs.length} total</span>
        </div>
        {loading ? (
          <p className="small muted">Loading…</p>
        ) : orgs.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon"><Building2 aria-hidden="true" /></div>
            <p><strong>No organizations yet</strong><br />Create one above to get started.</p>
          </div>
        ) : (
          <TableViewport label="Organizations">
            <table className="admin-table roster-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Slug</th>
                  <th>Active members</th><th>Administrators</th>
                  <th>Events</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.id}>
                    <td data-label="ID">{o.id}</td>
                    <td data-label="Name"><strong>{o.name}</strong></td>
                    <td data-label="Slug"><code>{o.slug}</code></td>
                    <td data-label="Active members">{o.members}</td>
                    <td data-label="Admins">{o.admins || 'None assigned'}{o.pending.length>0 && <div>{o.pending.length} incomplete</div>}</td>
                    <td data-label="Events">{o.events}</td>
                    <td data-label="Status">
                      {o.is_active ? (
                        <span className="status-badge status-active">Active</span>
                      ) : (
                        <span className="status-badge status-inactive">Inactive</span>
                      )}
                    </td>
                    <td>
                      <div className="action-buttons">
                        <Link to={`/super-admin/org/${o.id}`} className="btn btn-sm btn-primary">Manage</Link>
                        <button className="btn btn-sm btn-ghost" type="button" disabled={disabled} onClick={() => toggleActive(o)}>
                          {o.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableViewport>
        )}
      </section>
    </div>
  )
}
