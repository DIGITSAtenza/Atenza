import { parse } from './roster'
import { validate } from './model'
import type { Mapping, Sheet } from './model'

let sheet: Sheet
self.onmessage = async ({ data }: MessageEvent<{ file: File } | { mapping: Mapping }>) => {
  try {
    if ('file' in data) {
      sheet = await parse(data.file)
      self.postMessage({ headers: sheet.headers, total: sheet.lines.length })
    } else {
      const rows = validate(sheet.lines, data.mapping, (progress) => self.postMessage({ progress }))
      self.postMessage({ rows })
    }
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'Check the file format and try again.',
    })
  }
}
