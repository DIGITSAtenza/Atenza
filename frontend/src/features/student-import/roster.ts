import { unzipSync, strFromU8 } from 'fflate'
import readWorkbook from 'read-excel-file/web-worker'
import type { Line, Sheet } from './model'

function csv(text: string) {
  const lines: Line[] = []
  let number = 1,
    start = 1,
    value = '',
    quoted = false,
    closed = false
  let cells: string[] = []
  const src = text.replaceAll(/\r\n?/g, '\n')
  for (let i = 0; i <= src.length; i++) {
    const c = src[i] ?? '\n'
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          value += '"'
          i++
        } else {
          quoted = false
          closed = true
        }
      } else {
        value += c
        if (c === '\n') {
          number++
        }
      }
    } else if (c === ',' || c === '\n') {
      cells.push(value.trim())
      if (cells.length > 100) {
        throw new Error('Use at most 100 columns.')
      }
      closed = false
      value = ''
      if (c === '\n') {
        if (cells.some(Boolean)) {
          lines.push({ number: start, cells })
        }
        cells = []
        start = ++number
      }
    } else if (c === '"' && !value && !closed) {
      quoted = true
    } else if (closed || c === '"' || c === '\0') {
      throw new Error('Malformed CSV on line ' + number)
    } else {
      value += c
    }
    if (lines.length > 5001) {
      throw new Error('Use at most 5,000 records.')
    }
  }
  if (quoted) {
    throw new Error('Unclosed quote on line ' + start)
  }
  return lines
}

async function workbook(input: ArrayBuffer) {
  let size = 0
  const files = unzipSync(new Uint8Array(input), {
    filter: (entry) => {
      size += entry.originalSize
      if (size > 32 * 1024 * 1024) {
        throw new Error('Workbook expands beyond 32 MB. Export as CSV.')
      }
      return entry.name.startsWith('xl/worksheets/') && entry.name.endsWith('.xml')
    },
  })
  for (const data of Object.values(files)) {
    const xml = strFromU8(data)
    if (/<(?:\w+:)?f[\s/>]/.test(xml)) {
      throw new Error('Replace Excel formulas with values.')
    }
    for (const match of xml.matchAll(/\br="([A-Z]+)(\d+)"/g)) {
      if (match[1].length > 2 || Number(match[2]) > 10_000) {
        throw new Error('Remove unused rows and columns.')
      }
    }
  }
  const sheets = await readWorkbook(input, { detailed: true, worker: false })
  if (sheets.length !== 1) {
    throw new Error('Upload a workbook with one worksheet.')
  }
  return sheets[0].cells
    .map((row, index) => ({
      number: index + 1,
      cells: Array.from(row, (cell) => {
        if (cell?.formula !== undefined) {
          throw new Error('Replace formulas with values.')
        }
        const v = cell?.value
        if (v && typeof v === 'object') {
          return v.toISOString().slice(0, 10)
        }
        if (typeof v === 'number' && cell.format === '0000000') {
          return String(v).padStart(7, '0')
        }
        return String(v ?? '').trim()
      }),
    }))
    .filter((line) => line.cells.some(Boolean))
}

export async function parse(file: File): Promise<Sheet> {
  if (file.size > 5 * 1024 * 1024 || !/\.(csv|xlsx)$/i.test(file.name)) {
    throw new Error('Choose a CSV or XLSX file up to 5 MB.')
  }
  const bytes = await file.arrayBuffer()
  const [header, ...lines] = /\.csv$/i.test(file.name)
    ? csv(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    : await workbook(bytes)
  if (!header || !lines.length || lines.length > 5000) {
    throw new Error('Include a header and 1 to 5,000 student records.')
  }
  if (header.cells.some((h) => /^[=+@-]/.test(h))) {
    throw new Error('Replace formula-like headers with column names.')
  }
  if (header.cells.length > 100 || lines.some((l) => l.cells.length > header.cells.length)) {
    throw new Error('Check column counts and headers. Use at most 100 columns.')
  }
  return { headers: header.cells, lines }
}
