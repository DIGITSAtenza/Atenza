import { csvCell, downloadBlob } from '../../lib/reports'
import { supabase } from '../../lib/supabase'
import type { AttendanceEvent, OfficerRole, UserProfile } from '../../lib/types'

export type AdminView = 'overview' | 'officers'

export interface RecordSet {
  users: UserProfile[]
  roles: OfficerRole[]
  events: AttendanceEvent[]
}

interface AttendanceExportRow {
  student_name: string | null
  section: string | null
  event_id: string
  session_type: string | null
  scan_time: string | null
  status: string | null
}

export const YEAR_ORDER: Record<string, number> = {
  '1st Year': 1,
  '2nd Year': 2,
  '3rd Year': 3,
  '4th Year': 4,
}

export async function loadAdminRecords(): Promise<RecordSet> {
  const [usersRes, rolesRes, eventsRes] = await Promise.all([
    supabase
      .from('users')
      .select(
        'id,student_id,first_name,last_name,middle_initial,section,year_level,is_active,is_admin,is_verified,email,created_at,email_verification_token',
      )
      .order('id', { ascending: true })
      .returns<UserProfile[]>(),
    supabase.from('officer_roles').select('*').returns<OfficerRole[]>(),
    supabase.from('events').select('*').order('event_date', { ascending: false }).returns<AttendanceEvent[]>(),
  ])
  return {
    users: usersRes.data ?? [],
    roles: rolesRes.data ?? [],
    events: eventsRes.data ?? [],
  }
}

export function sortUsers(a: UserProfile, b: UserProfile): number {
  return (
    (YEAR_ORDER[a.year_level] ?? 9) - (YEAR_ORDER[b.year_level] ?? 9) ||
    (a.section ?? '').localeCompare(b.section ?? '') ||
    (a.last_name ?? '').localeCompare(b.last_name ?? '') ||
    (a.first_name ?? '').localeCompare(b.first_name ?? '')
  )
}

export function userInitials(user: UserProfile): string {
  return `${user.first_name?.[0] ?? ''}${user.last_name?.[0] ?? ''}`.toUpperCase()
}

export function userStatusLabel(user: UserProfile): { cls: string; text: string } {
  if (user.is_active !== 1) {
    return { cls: 'status-inactive', text: 'Inactive' }
  }
  return { cls: 'status-active', text: 'Active' }
}

export async function exportAttendanceSheetCsv(): Promise<{ count?: number; error?: string }> {
  const { data, error } = await supabase
    .from('attendance')
    .select('student_name, section, event_id, session_type, scan_time, status')
    .order('student_name', { ascending: true })
    .returns<AttendanceExportRow[]>()

  if (error) {
    return { error: `Google Sheets export failed: ${error.message}` }
  }

  const rows = data ?? []
  const lines = ['Date,Timestamp,Name,Section,Event,Session,Status']
  for (const row of rows) {
    const dt = row.scan_time ?? ''
    const date = dt.slice(0, 10)
    const time = dt.slice(11, 19)
    lines.push(
      [date, time, row.student_name, row.section, row.event_id, row.session_type, row.status]
        .map(csvCell)
        .join(','),
    )
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  downloadBlob(blob, 'digits-attendance-sheet.csv')
  return { count: rows.length }
}
