import { YEAR_LEVELS } from '../../lib/types'

export const columns = [
  'student_id',
  'last_name',
  'first_name',
  'section',
  'year_level',
  'gender',
  'middle_initial',
  'date_of_birth',
  'email',
  'contact',
] as const
export const required = columns.slice(0, 6)
type Field = (typeof columns)[number]
export type Mapping = Record<Field, number>
export interface Line {
  number: number
  cells: string[]
}
export interface Row {
  number: number
  values: Record<Field, string>
  issues: string[]
}
export interface Sheet {
  headers: string[]
  lines: Line[]
}
const aliases: Record<Field, string[]> = {
  student_id: ['id', 'studentnumber', 'studentno', 'studentidnumber'],
  last_name: ['surname', 'familyname'],
  first_name: ['givenname'],
  section: ['class', 'block'],
  year_level: ['year', 'level'],
  gender: ['sex'],
  middle_initial: ['mi'],
  date_of_birth: ['birthdate', 'birthday', 'dob'],
  email: ['emailaddress'],
  contact: ['phone', 'mobile', 'contactnumber'],
}
export function mapping(headers: string[]) {
  const result: Mapping = {
    student_id: -1,
    last_name: -1,
    first_name: -1,
    section: -1,
    year_level: -1,
    gender: -1,
    middle_initial: -1,
    date_of_birth: -1,
    email: -1,
    contact: -1,
  }
  for (const key of columns) {
    result[key] = headers.findIndex((h) => {
      const name = h.toLowerCase().replaceAll(/[^a-z0-9]/g, '')
      return name === key.replaceAll('_', '') || aliases[key].includes(name)
    })
  }
  return result
}

const formula = /^[\s\uFEFF]*[=+@-]/
export function validate(lines: Line[], map: Mapping, progress: (n: number) => void = () => {}): Row[] {
  const counts = new Map<string, number>()
  for (const line of lines) {
    const id = line.cells[map.student_id]
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return lines.map(({ number, cells }, i) => {
    const values: Row['values'] = {
      student_id: '',
      last_name: '',
      first_name: '',
      section: '',
      year_level: '',
      gender: '',
      middle_initial: '',
      date_of_birth: '',
      email: '',
      contact: '',
    }
    const issues: string[] = []
    for (const key of columns) {
      values[key] = cells[map[key]] ?? ''
      if (required.includes(key) && !values[key]) {
        issues.push('Provide ' + key)
      }
      if (values[key].length > 254) {
        issues.push('Shorten ' + key + ' to 254 characters')
      }
    }
    if (cells.some((c, index) => formula.test(c) && !(index === map.contact && /^[+]639[0-9]{9}$/.test(c)))) {
      issues.push('Replace formula-like cells with plain values')
    }
    if (!/^\d{7}$/.test(values.student_id)) {
      issues.push('Use a seven-digit student ID')
    }
    if ((counts.get(values.student_id) ?? 0) > 1) {
      issues.push('Duplicate ID. Keep only one row')
    }
    values.section = values.section.toUpperCase()
    values.email = values.email.toLowerCase()
    const year = /^(?:year\s*)?([1-4])(?:st|nd|rd|th)?(?:\s*year)?$/i.exec(values.year_level)
    if (year) {
      values.year_level = YEAR_LEVELS[Number(year[1]) - 1]
    } else {
      issues.push('Choose year 1 to 4')
    }
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
      issues.push('Correct the email address')
    }
    const dob = values.date_of_birth
    if (
      dob &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
        !Number.isFinite(Date.parse(dob)) ||
        new Date(dob).toISOString().slice(0, 10) !== dob ||
        Date.parse(dob) > Date.now())
    ) {
      issues.push('Use a valid birth date YYYY-MM-DD')
    }
    if (i % 250 === 0) {
      progress(i)
    }
    return { number, values, issues }
  })
}

export function encodeCsv(rows: string[][]) {
  return rows
    .map((row) =>
      row
        .map((value) => '"' + (formula.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"')
        .join(','),
    )
    .join('\r\n')
}
