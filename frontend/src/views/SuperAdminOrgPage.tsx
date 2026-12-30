import { LocalTime } from '../components/LocalTime'
import { apiConfigured } from '../lib/api'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Building2, Lock, Users } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import TableViewport from '../components/TableViewport'
import { isSuperAdmin } from '../lib/types'
import { useOrganizations } from '../features/organizations/administration'

export default function SuperAdminOrgPage() {
  const { orgId } = useParams()
  const id = Number(orgId)
  const { profile } = useAuth()
  const superAdmin = isSuperAdmin(profile)

  if (!superAdmin) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon"><Lock aria-hidden="true" /></div>
        <p><strong>Super admin only</strong><br />This console is restricted to platform super admins.</p>
      </div>
    )
  }

  if (!Number.isInteger(id) || id <= 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon"><Building2 aria-hidden="true" /></div>
        <p><strong>Invalid organization</strong><br />Choose an organization from the console.</p>
        <Link to="/super-admin" className="btn btn-sm btn-primary">All Organizations</Link>
      </div>
    )
  }

  return <OrganizationDetail key={String(profile?.id)+'/'+id} id={id} />
}

function OrganizationDetail({id}:{id:number}) {
  const {orgs,loading,disabled,feedback,toggleActive,membership,ask,provision,cancel}=useOrganizations(id)
  const org=orgs[0]
  const members=org?.people ?? []
  const blocked=disabled || !org?.is_active
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [middleInitial, setMiddleInitial] = useState('')
  const [password, setPassword] = useState('')

  const [memberSid, setMemberSid] = useState('')
  const [memberAdmin, setMemberAdmin] = useState(false)

  function createOrgAdmin(e:React.FormEvent) {
    e.preventDefault()
    if (blocked || !apiConfigured) { return }
    void provision({first_name:firstName.trim(),last_name:lastName.trim(),middle_initial:middleInitial.trim()},password,()=>{
      setFirstName('')
      setLastName('')
      setMiddleInitial('')
      setPassword('')
    })
  }

  function addMember(e:React.FormEvent) {
    e.preventDefault()
    if (blocked || !org) { return }
    ask({org,action:'add',subject:memberSid.trim()+' · '+(memberAdmin?'Administrator':'Member'),
      fields:{student:memberSid.trim(),admin:memberAdmin},done:()=>{setMemberSid('');setMemberAdmin(false)}})
  }

  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>{org?.name ?? 'Organization'} <span className="muted small">({org?.slug ?? id})</span></h1>
          <p className="welcome-sub">
            {org ? (
              <>
                {org.is_active ? (
                  <span className="status-badge status-active">Active</span>
                ) : (
                  <span className="status-badge status-inactive">Inactive</span>
                )}{' '}
                {org.members} active member(s) · {org.admins} admin(s)
              </>
            ) : (
              'Loading organization…'
            )}
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-ghost" onClick={() => { if (org) { toggleActive(org) } }} disabled={!org || disabled}>
            {org?.is_active ? 'Deactivate Organization' : 'Activate Organization'}
          </button>
          <Link to="/super-admin" className="btn btn-ghost">← All Organizations</Link>
        </div>
      </section>

      {feedback}
      {org && !org.is_active && <p role="status">Reactivate this organization to make changes.</p>}
      {org && !org.admins && <p role="status">No active administrator. Add one before adding regular members.</p>}
      {org?.pending.map(item=><div key={item.request} className="task-paper">
        <strong>Incomplete administrator request · {item.login}</strong>
        <p><LocalTime value={item.created} /> · Refresh to check completion. Cancel an abandoned request before starting over.</p>
        <button type="button" className="btn btn-ghost" disabled={blocked} onClick={()=>cancel(org,item.request,item.login)}>Cancel request</button>
      </div>)}

      <section className="task-paper">
        <div className="section-header">
          <h2>Create Org Admin</h2>
        </div>
        <p className="text-muted">
          Professors/officers have no student ID — a login ID is assigned automatically (ADMIN002, ADMIN003, …).
          An org must have an admin before other members can be added.
        </p>
        <form className="prov-form" onSubmit={(e) => { void createOrgAdmin(e) }}>
          <div className="form-row">
            <label htmlFor="first_name">First name</label>
            <input id="first_name" type="text" required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </div>
          <div className="form-row">
            <label htmlFor="last_name">Last name</label>
            <input id="last_name" type="text" required value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>
          <div className="form-row">
            <label htmlFor="middle_initial">M.I. <span className="muted small">(optional)</span></label>
            <input
              id="middle_initial"
              type="text"
              maxLength={1}
              style={{ minWidth: 60 }}
              value={middleInitial}
              onChange={(e) => setMiddleInitial(e.target.value.toUpperCase())}
            />
          </div>
          <div className="form-row">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={blocked || !apiConfigured}>
            Create Org Admin
          </button>
        </form>
        {!apiConfigured && (
          <p className="small muted" style={{ marginTop: 10 }}>
            Set <code>VITE_API_BASE</code> to the Hono Worker URL to enable Auth account creation.
          </p>
        )}
      </section>

      <section className="task-paper">
        <div className="section-header">
          <h2>Add Member</h2>
        </div>
        <form className="prov-form" onSubmit={(e) => { void addMember(e) }}>
          <div className="form-row">
            <label htmlFor="student_id">Student ID</label>
            <input
              id="student_id"
              type="text"
              required
              placeholder="7-digit ID or ADMINnnn"
              value={memberSid}
              onChange={(e) => setMemberSid(e.target.value)}
            />
          </div>
          <div className="form-row checkbox-row">
            <label>
              <input type="checkbox" checked={memberAdmin} onChange={(e) => setMemberAdmin(e.target.checked)} /> Org admin
            </label>
          </div>
          <button className="btn btn-primary" type="submit" disabled={blocked || (!memberAdmin && !org?.admins)}>
            Add Member
          </button>
        </form>
      </section>

      <section className="task-paper">
        <div className="section-header">
          <h2>Members ({members.length})</h2>
          {loading && <span className="small muted">Loading…</span>}
        </div>
        {members.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon"><Users aria-hidden="true" /></div>
            <p><strong>No members yet</strong><br />Create an org admin or add an existing student.</p>
          </div>
        ) : (
          <TableViewport label="Organization members">
            <table className="admin-table roster-table">
              <thead>
                <tr>
                  <th>Student ID</th>
                  <th>Name</th>
                  <th>Section</th>
                  <th>Year</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.user_id}>
                    <td data-label="Student ID"><strong>{m.users?.student_id ?? m.user_id}</strong></td>
                    <td data-label="Name">
                      {m.users ? `${m.users.last_name}, ${m.users.first_name}` : '—'}
                    </td>
                    <td data-label="Section">{m.users?.section ?? '—'}</td>
                    <td data-label="Year">{m.users?.year_level ?? '—'}</td>
                    <td data-label="Role">
                      {m.is_admin ? (
                        <span className="role-badge">Org Admin</span>
                      ) : (
                        <span className="text-muted">Member</span>
                      )}
                    </td>
                    <td data-label="Status">
                      {m.status === 'active' ? (
                        <span className="status-badge status-active">Active</span>
                      ) : (
                        <span className="status-badge status-inactive">{m.status}</span>
                      )}
                    </td>
                    <td>
                      <div className="action-buttons">
                        <button type="button" className="btn btn-sm btn-primary" disabled={blocked || m.status!=='active' || (m.is_admin && m.users.is_active===1 && org.admins<=1)} onClick={() => membership(org,m,m.is_admin?'demote':'promote')}>
                          {m.is_admin ? 'Demote' : 'Make Admin'}
                        </button>
                        <button type="button" className="btn btn-sm btn-danger" disabled={blocked || m.status!=='active' || (m.is_admin && m.users.is_active===1 && org.admins<=1)} onClick={() => membership(org,m,'remove')}>
                          Remove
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
      <section className="task-paper">
        <h2>Organization activity</h2>
        {!org?.history.length && <p>No activity recorded.</p>}
        <ol className="case-list">
          {org?.history.map((entry,index)=><li key={index}>
            <strong>{entry.action.replace(/^org_/,'').replaceAll('_',' ')}</strong> · {entry.actor} · <LocalTime value={entry.at} />
            <p>{entry.details}</p>
          </li>)}
        </ol>
      </section>
    </div>
  )
}
