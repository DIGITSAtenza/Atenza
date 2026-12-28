import { manilaDate, manilaTimestamp } from '../../lib/attendanceDate'
import type { Page, Report, Request } from './types'

const columns = {
  attendance: ['Date', 'Timestamp', 'Name', 'Section', 'Event', 'Session', 'Status'],
  summary: ['Student ID', 'Name', 'Section', 'AM', 'AM Time In', 'AM Time Out', 'PM', 'PM Time In', 'PM Time Out', 'Overall'],
  analytics: ['Event', 'Event ID', 'Date', 'Scans', 'Present', 'Late'],
}
const labels = new Map([['am_in','AM Time In'], ['am_out','AM Time Out'], ['pm_in','PM Time In'], ['pm_out','PM Time Out']])

export function formatReport(request: Request, data: Page, now = new Date()): Report {
  const { kind, eventId, format } = request
  const title = { attendance: 'Attendance records', summary: 'Student attendance summary', analytics: 'Attendance analytics' }[kind]
  const suffix = kind === 'analytics' ? '' : '-' + (eventId || 'all').replaceAll(/[^a-zA-Z0-9_-]/g, '_')
  const rows = data.rows.map(({ cells }) => {
    const row = cells.map(cell => String(cell ?? ''))
    if (kind === 'attendance') {
      row[1] = manilaTimestamp(row[1])
      row[5] = labels.get(row[5]) ?? row[5]
    } else if (kind === 'summary') {
      for (const index of [4, 5, 7, 8]) { row[index] = manilaTimestamp(row[index]) }
    }
    return row
  })
  const sort = kind === 'summary' ? 1 : 2
  rows.sort((a,b) => a[sort].localeCompare(b[sort]))
  return {
    organization: data.organization, logo: data.logo, event: data.event, title,
    filename: `${kind}${suffix}-${manilaDate(now)}.${format}`,
    headers: columns[kind], rows, generated: manilaTimestamp(now.toISOString()),
  }
}
