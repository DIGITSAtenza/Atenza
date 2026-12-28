import { centavos } from '../../lib/finance'
import { parseQrPayload } from '../../lib/qr'
import type { Command } from '../../../../shared/ledger'
import { NON_MONETARY_ACTIONS } from './format'
import type { Account, Transaction } from './format'

export async function compressScreenshot(file: File): Promise<string> {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1000 / Math.max(image.width, image.height))
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return canvas.toDataURL('image/jpeg', 0.72)
}

export async function scanStudentQrFile(file: File, accounts: Account[]): Promise<string> {
  const { Html5Qrcode } = await import('html5-qrcode')
  const reader = new Html5Qrcode('finance-reader')
  const result = parseQrPayload(await reader.scanFile(file, false))
  reader.clear()
  if (!result || !accounts.some((entry) => entry.person.id === result.studentId)) {
    throw new Error('No match')
  }
  return result.studentId
}

export async function parseImportFile(
  file: File,
  accounts: Account[],
  history: Transaction[],
  actorId: string,
): Promise<Command[]> {
  if (file.size > 500_000) {
    throw new Error('Use a file under 500 KB.')
  }
  const lines = file.name.endsWith('.xlsx')
    ? await (await import('read-excel-file/browser')).readSheet(file)
    : (await file.text())
        .trim()
        .split(/\r?\n/)
        .map((row) => row.split(','))
  const refs = new Set(history.map((entry) => entry.ref))
  if (lines.length > 201 || lines[0]?.join(',') !== 'student,debt,pesos,reference') {
    throw new Error('Use the template header and up to 200 payments.')
  }
  const amounts = new Map<string, number>()
  return lines.slice(1).map((line, index) => {
    const [who, debt, value, ref] = line.map((cell) =>
      String(cell ?? '')
        .trim()
        .toUpperCase(),
    )
    const item = accounts
      .find((entry) => entry.person.id === who)
      ?.items.find((row) => row.id.toUpperCase() === debt)
    const cents = centavos(value)
    const amount = (amounts.get(debt) ?? 0) + cents
    if (!item || !ref || !cents || refs.has(ref) || amount > item.available || who === actorId) {
      throw new Error(`Row ${index + 2}: check the student, debt ID, balance and duplicate references.`)
    }
    refs.add(ref)
    amounts.set(debt, amount)
    return { action: 'import', student: who, debt: item.id, cents, ref }
  })
}

export function activityExportRows(activity: Transaction[]): string[][] {
  const lines = [
    ['Time', 'Reference', 'Student', 'Target', 'Campaign', 'Action', 'PHP', 'Actor', 'Note'],
    ...activity.map((entry) => [
      entry.at,
      entry.id,
      entry.student,
      entry.target,
      entry.action === 'grant' ? entry.debt : '',
      entry.action,
      NON_MONETARY_ACTIONS.has(entry.action) ? '' : String(entry.cents / 100),
      entry.actor,
      entry.note,
    ]),
  ]
  return lines
}

export async function exportActivityExcel(activity: Transaction[]): Promise<void> {
  const write = (await import('write-excel-file/browser')).default
  const lines = activityExportRows(activity)
  await write(lines.map((line) => line.map((value) => ({ value, type: String })))).toFile('finance.xlsx')
}
