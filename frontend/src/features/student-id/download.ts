import type { StudentEvent } from '../../lib/studentEvents'

export function sanitizeQrFilename(eventId: string): string {
  const cleaned = eventId.trim().replaceAll(/[^a-zA-Z0-9_-]+/g, '-').replaceAll(/^-+|-+$/g, '')
  return `Atenza-${cleaned || 'attendance-qr'}.png`
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not decode the QR code image.'))
    image.src = src
  })
}

export interface DownloadQrResult {
  ok: boolean
  message: string
}

export async function downloadQrCard(
  src: string,
  event: Pick<StudentEvent, 'event_id' | 'event_name' | 'event_date'>,
  loader: (url: string) => Promise<HTMLImageElement> = loadImage,
): Promise<DownloadQrResult> {
  try {
    const image = await loader(src)
    const canvas = document.createElement('canvas')
    canvas.width = 704
    canvas.height = 820
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return { ok: false, message: 'Could not prepare the downloadable QR card in this browser.' }
    }

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 704, 820)
    ctx.fillStyle = '#800020'
    ctx.font = 'bold 32px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Atenza', 352, 48)
    ctx.drawImage(image, 32, 72, 640, 640)
    ctx.fillText(event.event_name, 352, 758, 640)
    ctx.font = '24px sans-serif'
    ctx.fillText(event.event_date, 352, 795)

    const href = canvas.toDataURL('image/png')
    const link = document.createElement('a')
    link.download = sanitizeQrFilename(event.event_id)
    link.href = href
    document.body.append(link)
    try {
      link.click()
    } finally {
      link.remove()
    }

    return { ok: true, message: 'QR card saved for offline use.' }
  } catch {
    return {
      ok: false,
      message: 'Could not save the QR card. Please try again or take a screenshot.',
    }
  }
}
