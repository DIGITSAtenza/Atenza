import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { AdminOfficersSection } from '../features/admin/AdminOfficersSection'
import { AdminOverviewSection } from '../features/admin/AdminOverviewSection'
import { loadAdminRecords } from '../features/admin/types'
import type { AdminView, RecordSet } from '../features/admin/types'
import { apiConfigured, apiRequest } from '../lib/api'
import { supabase } from '../lib/supabase'
import type { UserProfile } from '../lib/types'

export default function AdminPage({ initialTab = 'overview' }: { initialTab?: AdminView } = {}) {
  const view: AdminView = initialTab === 'officers' ? 'officers' : 'overview'
  const { profile } = useAuth()
  const [records, setRecords] = useState<RecordSet | null>(null)
  const [flash, setFlash] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const refresh = useCallback(async () => {
    setRecords(await loadAdminRecords())
  }, [])

  useEffect(() => {
    let active = true
    void loadAdminRecords().then((next) => {
      if (active) {
        setRecords(next)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const flashMsg = useCallback((kind: 'ok' | 'err', text: string) => {
    if (!text) {
      return
    }
    setFlash({ kind, text })
    window.setTimeout(() => setFlash((prev) => (prev?.text === text ? null : prev)), 4200)
  }, [])

  async function run(fn: () => Promise<string | null>, success?: string) {
    const err = await fn()
    if (err) {
      flashMsg('err', err)
    } else {
      if (success) {
        flashMsg('ok', success)
      }
      await refresh()
    }
  }

  async function verifyUser(user: UserProfile) {
    await run(async () => {
      const { error } = await supabase.rpc('verify_user', { p_user_id: user.id })
      return error ? `Verify failed: ${error.message}` : null
    }, `${user.student_id} verified.`)
  }

  async function toggleActive(user: UserProfile) {
    await run(async () => {
      const { error } = await supabase.rpc('set_user_active', {
        p_user_id: user.id,
        p_active: user.is_active !== 1,
      })
      return error ? `Update failed: ${error.message}` : null
    }, `${user.student_id} ${user.is_active === 1 ? 'disabled' : 'enabled'}.`)
  }

  async function deleteOne(user: UserProfile): Promise<string | null> {
    if (apiConfigured) {
      try {
        const result = await apiRequest<{ ok: boolean; authDeleted: boolean; warning?: string }>(
          `/api/admin/users/${user.id}/delete`,
          { method: 'POST' },
        )
        if (result.warning) {
          flashMsg('err', result.warning)
        }
        return null
      } catch (error) {
        return `Delete failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      }
    }
    const { error } = await supabase.rpc('delete_user_local', { p_user_id: user.id })
    return error ? `Delete failed: ${error.message}` : null
  }

  async function deleteUser(user: UserProfile) {
    const ok = window.confirm(
      `Delete ${user.last_name}, ${user.first_name} (${user.student_id})?\nThis also removes their attendance, summary, notifications and officer roles.` +
        (apiConfigured ? '\nTheir Supabase Auth login is deleted too.' : ''),
    )
    if (!ok) {
      return
    }
    await run(async () => deleteOne(user), `${user.student_id} deleted.`)
  }

  async function deleteMany(usersToDelete: UserProfile[]) {
    if (usersToDelete.length === 0) {
      return
    }
    const ok = window.confirm(
      `Delete ${usersToDelete.length} selected user(s)?\nThis removes their roles, attendance and account — cannot be undone.`,
    )
    if (!ok) {
      return
    }
    const errors: string[] = []
    for (const user of usersToDelete) {
      const err = await deleteOne(user)
      if (err) {
        errors.push(err)
      }
    }
    await refresh()
    if (errors.length > 0) {
      flashMsg('err', errors[0])
    } else {
      flashMsg('ok', `${usersToDelete.length} member account(s) deleted.`)
    }
  }

  async function deleteAllRoles() {
    const ok = window.confirm(
      'Delete ALL officer role assignments?\nMembers keep their accounts — every officer role is removed. This cannot be undone.',
    )
    if (!ok) {
      return
    }
    await run(async () => {
      const { error } = await supabase.rpc('delete_all_roles')
      return error ? `Delete all roles failed: ${error.message}` : null
    }, 'All officer roles removed.')
  }

  async function deleteAllMembers() {
    const ok = window.confirm(
      'Delete ALL member accounts?\nThis removes every non-admin user with their roles, attendance, summaries and notifications — admin accounts are kept. Cannot be undone.',
    )
    if (!ok) {
      return
    }
    const phrase = window.prompt('This cannot be undone. Type DELETE ALL to confirm:')
    if (phrase === null) {
      return
    }
    if (phrase.trim().toUpperCase() !== 'DELETE ALL') {
      flashMsg('err', 'Confirmation phrase did not match — nothing was deleted.')
      return
    }
    await run(async () => {
      const { error } = await supabase.rpc('delete_all_members')
      return error ? `Delete all members failed: ${error.message}` : null
    }, 'All member accounts deleted.')
  }

  async function assignOfficer(user: UserProfile, role: string) {
    await run(async () => {
      const { error } = await supabase.rpc('assign_officer', {
        p_student_id: user.student_id,
        p_role: role,
      })
      return error ? `Assign failed: ${error.message}` : null
    }, `${role} assigned to ${user.student_id}.`)
  }

  async function removeOfficer(user: UserProfile, role: string) {
    await run(async () => {
      const { error } = await supabase.rpc('remove_officer', {
        p_user_id: user.id,
        p_role: role,
      })
      return error ? `Remove failed: ${error.message}` : null
    }, `${role} removed from ${user.student_id}.`)
  }

  const rolesByUser = useMemo(() => {
    const map = new Map<number, string[]>()
    for (const role of records?.roles ?? []) {
      if (role.is_active !== 1) {
        continue
      }
      const list = map.get(role.user_id) ?? []
      list.push(role.role)
      map.set(role.user_id, list)
    }
    return map
  }, [records])

  const body = !records ? (
    <div className="loading-page" role="status">
      Loading admin panel…
    </div>
  ) : view === 'officers' ? (
    <AdminOfficersSection
      records={records}
      rolesByUser={rolesByUser}
      onAssign={assignOfficer}
      onRemove={removeOfficer}
      onDelete={deleteUser}
      onDeleteAllRoles={deleteAllRoles}
      onDeleteAllMembers={deleteAllMembers}
    />
  ) : (
    <AdminOverviewSection
      records={records}
      rolesByUser={rolesByUser}
      onVerify={verifyUser}
      onToggle={toggleActive}
      onDelete={deleteUser}
      onDeleteMany={deleteMany}
      onFlash={flashMsg}
      signedInAs={profile?.student_id ?? ''}
    />
  )

  return (
    <>
      {flash?.text && (
        <div
          role={flash.kind === 'ok' ? 'status' : 'alert'}
          className={`flash-message ${flash.kind === 'ok' ? 'flash-success' : 'flash-danger'}`}
        >
          {flash.text}
        </div>
      )}
      {body}
    </>
  )
}
