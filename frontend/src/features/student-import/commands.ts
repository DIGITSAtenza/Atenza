import { supabase } from '../../lib/supabase'
import { downloadBlob } from '../../lib/reports'
import { columns, encodeCsv } from './model'
import type { Row } from './model'

export type Status =
  | 'create'
  | 'link'
  | 'member'
  | 'duplicate'
  | 'invalid'
  | 'unresolved'
  | 'excluded'
  | 'conflict'
  | 'created'
  | 'linked'
export interface Counts {
  created: number
  linked: number
  skipped: number
}
export interface History {
  actor: string
  file: string
  at: string
  counts: Counts
}
export interface Result extends Counts {
  statuses: Status[]
}
export const messages: Record<Status, string> = {
  create: 'Create profile',
  link: 'Verified match · select to add membership',
  member: 'Already a member · no changes',
  duplicate: 'Duplicate ID · keep one row',
  invalid: 'Check required fields and formats',
  unresolved: 'Check student ID, name and confirmed email with the student',
  excluded: 'Excluded from import',
  conflict: 'Record changed · preview again',
  created: 'Profile created',
  linked: 'Membership added',
}

export function imports(org: number, actor: number) {
  async function rpc<T>(action: string, args: object = {}) {
    const { data, error } = await supabase
      .rpc('student_import', { p_org: org, p_actor: actor, p_action: action, ...args })
      .single<T>()
    if (error || !data) {
      throw new Error(error?.message || 'No response. Retry this request.')
    }
    return data
  }
  return {
    history: () => rpc<History[]>('history'),
    submit(rows: Row[], file: string, commit?: { key: string; statuses: Status[]; links: Set<number> }) {
      const payload = rows.map((row, index) => {
        if (row.issues.length) {
          return { invalid: true }
        }
        const status = commit?.statuses[index]
        const decision =
          status === 'create' || (status === 'link' && commit?.links.has(index)) ? status : 'skip'
        return { ...row.values, decision }
      })
      return rpc<Result>(commit ? 'commit' : 'preview', {
        p_file: file,
        p_rows: payload,
        p_request: commit?.key ?? null,
      })
    },
  }
}

export function download(lines: string[][], name: string) {
  downloadBlob(new Blob([encodeCsv(lines)], { type: 'text/csv;charset=utf-8' }), name + '.csv')
}
export async function template(excel: boolean) {
  const lines = [
    [...columns],
    [
      '0012345',
      'Santos',
      'Ana',
      'AI11',
      '1st Year',
      'Female',
      'M',
      '2006-01-15',
      'ana@example.org',
      '09123456789',
    ],
  ]
  if (!excel) {
    download(lines, 'student-template')
    return
  }
  const write = (await import('write-excel-file/browser')).default
  await write(lines.map((line) => line.map((value) => ({ value, type: String })))).toFile(
    'student-template.xlsx',
  )
}
export function corrections(rows: Row[], statuses: Status[]) {
  const lines = [['source_row', ...columns, 'correction']]
  rows.forEach((row, i) => {
    const status = statuses[i]
    if (['create', 'link', 'created', 'linked', 'member'].includes(status)) {
      return
    }
    lines.push([
      String(row.number),
      ...columns.map((key) => row.values[key]),
      row.issues.join('; ') || messages[status],
    ])
  })
  return lines
}
