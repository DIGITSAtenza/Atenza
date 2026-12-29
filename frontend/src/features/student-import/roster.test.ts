import { expect, it, vi } from 'vitest'
import write from 'write-excel-file/node'
import { strToU8, zipSync } from 'fflate'
import { parse } from './roster'
import { encodeCsv, mapping, validate } from './model'
import { corrections } from './commands'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))
const headers = ['ID', 'Surname', 'Given Name', 'Block', 'Year', 'Sex', 'DOB', 'Email Address']
const student = ['0012345', 'Santos', 'Ana', 'ai11', '1', 'F', '2006-01-15', 'ANA@example.org']
const file = (text: string) => new File([text], 'roster.csv')
it('maps headers, normalizes values and preserves source line numbers', async () => {
  const sheet = await parse(file(headers.join(',') + '\n\n' + student.join(',')))
  const rows = validate(sheet.lines, mapping(sheet.headers))
  expect(rows[0]).toMatchObject({
    number: 3,
    issues: [],
    values: { student_id: '0012345', section: 'AI11', year_level: '1st Year', email: 'ana@example.org' },
  })
})
it('flags every duplicate, checks all fields and escapes report cells', async () => {
  const bad = '0012345,=formula,,ai11,7,F,2006-02-30,invalid'
  const sheet = await parse(file([headers.join(','), student.join(','), bad].join('\n')))
  const rows = validate(sheet.lines, mapping(sheet.headers))
  expect(rows.every((row) => row.issues.some((issue) => issue.includes('Duplicate')))).toBe(true)
  expect(rows[1].issues.length).toBeGreaterThanOrEqual(6)
  const report = corrections(rows, ['duplicate', 'invalid'])
  expect(report[2][0]).toBe('3')
  expect(encodeCsv(report)).toContain("'=formula")
})
it('reads a real Excel worksheet with text IDs', async () => {
  const buffer = await write(
    [headers, student].map((line) => line.map((value) => ({ value, type: String }))),
  ).toArrayBuffer()
  const sheet = await parse(new File([buffer], 'roster.xlsx'))
  expect(sheet.lines[0]).toEqual({ number: 2, cells: student })
})
it('rejects formulas, malformed files and exceeded limits', async () => {
  const bytes = zipSync({ 'xl/worksheets/sheet1.xml': strToU8('<c><f>SUM(A1)</f></c>') })
  await expect(parse(new File([Uint8Array.from(bytes)], 'bad.xlsx'))).rejects.toThrow(/formulas/)
  await expect(parse(new File(['bad'], 'bad.xlsx'))).rejects.toThrow()
  await expect(parse(file('id\n"broken'))).rejects.toThrow()
  await expect(parse(file('id\n' + '1\n'.repeat(5001)))).rejects.toThrow()
  await expect(parse(file('x'.repeat(5 * 1024 * 1024 + 1)))).rejects.toThrow()
  await expect(parse(new File(['a'], 'test.xls'))).rejects.toThrow()
})

it('allows a Philippine mobile number only in the contact column', () => {
  const map = mapping([...headers, 'Phone'])
  const row = (phone: string, surname = 'Santos') => {
    const cells = [...student, phone]
    cells[1] = surname
    return validate([{ number: 2, cells }], map)[0].issues
  }
  expect(row('+639171234567')).toEqual([])
  expect(row('+639171234567+1')).toContain('Replace formula-like cells with plain values')
  expect(row('', '+639171234567')).toContain('Replace formula-like cells with plain values')
})
