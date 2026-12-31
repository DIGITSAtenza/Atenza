import { csvCell } from '../../lib/reports'
import type { Report } from './types'

export function csvText(report: Report) {
  return '\uFEFF' + [report.headers, ...report.rows].map(row =>
    row.map(value => csvCell(value)).join(',')
  ).join('\r\n')
}
