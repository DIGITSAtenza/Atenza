import { csvCell } from '../../lib/reports'
import type { Report } from './types'

export function csvText(report: Report) {
  return '\uFEFF' + [report.headers, ...report.rows].map(row =>
    row.map(value => csvCell(/^(?:[\t\r\n]|[\s\uFEFF]*[=+@-])/.test(value) ? "'" + value : value)).join(',')
  ).join('\r\n')
}
