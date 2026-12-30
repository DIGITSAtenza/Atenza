// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { downloadQrCard, sanitizeQrFilename } from './download'

describe('student-id download', () => {
  it('sanitizes filenames safely', () => {
    expect(sanitizeQrFilename('EVT-20260820-ABC')).toBe('Atenza-EVT-20260820-ABC.png')
    expect(sanitizeQrFilename(' ../bad / id? ')).toBe('Atenza-bad-id.png')
    expect(sanitizeQrFilename('   ')).toBe('Atenza-attendance-qr.png')
  })

  it('renders the QR card, triggers download with sanitized filename, and cleans up', async () => {
    const ctx = {
      fillStyle: '',
      font: '',
      textAlign: '',
      fillRect: vi.fn(),
      fillText: vi.fn(),
      drawImage: vi.fn(),
    }
    const click = vi.fn()
    let downloadedName = ''
    const originalCreate = document.createElement.bind(document)
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toDataURL: () => 'data:image/png;base64,CARD',
        } as unknown as HTMLCanvasElement
      }
      const el = originalCreate(tag)
      if (tag === 'a') {
        el.click = () => {
          downloadedName = (el as HTMLAnchorElement).download
          click()
        }
      }
      return el
    })

    try {
      const result = await downloadQrCard(
        'data:image/png;base64,QR',
        { event_id: 'EVT-2026/01', event_name: 'General Assembly', event_date: '2026-08-20' },
        async () => ({} as HTMLImageElement),
      )
      expect(result).toEqual({ ok: true, message: 'QR card saved for offline use.' })
      expect(click).toHaveBeenCalledTimes(1)
      expect(downloadedName).toBe('Atenza-EVT-2026-01.png')
      expect(document.querySelectorAll('a')).toHaveLength(0)
    } finally {
      createSpy.mockRestore()
    }
  })

  it('returns an actionable error when image decoding fails', async () => {
    const result = await downloadQrCard(
      'data:image/png;base64,BROKEN',
      { event_id: 'EVT-1', event_name: 'Assembly', event_date: '2026-08-20' },
      async () => { throw new Error('decode failed') },
    )
    expect(result.ok).toBe(false)
    expect(result.message).toContain('screenshot')
  })
})
