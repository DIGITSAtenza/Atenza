import { downloadBlob } from '../../lib/reports'

const signatures = new Map([
  ['image/jpeg', [255,216,255]], ['image/png',[137,80,78,71,13,10,26,10]], ['application/pdf',[37,80,68,70,45]],
])

export function validateFiles(files: File[], remaining: number) {
  if (files.length > remaining) { throw new Error(`You can attach up to ${remaining} more files.`) }
  for (const file of files) {
    if (!signatures.has(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      throw new Error(`${file.name}: choose a nonempty JPEG, PNG or PDF up to 5 MB.`)
    }
  }
}

export async function encodeFiles(files: File[], remaining: number, signal: AbortSignal) {
  validateFiles(files, remaining)
  return Promise.all(files.map(async file => {
    signal.throwIfAborted()
    const data = await new Promise<string>((resolve,reject) => {
      const reader = new FileReader()
      const abort = () => reader.abort()
      signal.addEventListener('abort', abort, { once: true })
      reader.onloadend = () => signal.removeEventListener('abort', abort)
      reader.onabort = () => reject(signal.reason)
      reader.onerror = () => reject(new Error(`Could not read ${file.name}. Select it again.`))
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.readAsDataURL(file)
    })
    const prefix = atob(data.slice(0,12))
    if (!signatures.get(file.type)?.every((byte,i) => byte === prefix.charCodeAt(i))) {
      throw new Error(`${file.name}: contents do not match the selected file type.`)
    }
    return { mime: file.type, data }
  }))
}

export function downloadEvidence(id: string, file: {data:string; mime:string}) {
  if (!signatures.has(file.mime)) { throw new Error('Unsupported attachment.') }
  const bytes = Uint8Array.from(atob(file.data), char => char.charCodeAt(0))
  downloadBlob(new Blob([bytes], { type: file.mime }), `evidence-${id}.${file.mime.split('/')[1]}`)
}
