import { afterEach, expect, it, vi } from 'vitest'
import { preparePhoto } from './photos'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
it('rejects unsupported or oversized files before decoding', async () => {
  await expect(preparePhoto(new File([], 'bad.svg', { type: 'image/svg+xml' }))).rejects.toThrow(/JPEG/)
  await expect(preparePhoto(new File([new Uint8Array(3_000_000)], 'big.jpg', { type: 'image/jpeg' }))).rejects.toThrow(/2.5/)
})
it('resizes, compresses, and releases object URLs on success and failure', async () => {
  const release = vi.spyOn(URL, 'revokeObjectURL')
  const decode = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error())
  vi.stubGlobal('Image', class { naturalWidth = 800; naturalHeight = 400; decode = decode })
  const canvas = { width: 0, height: 0, getContext: () => ({ fillRect: vi.fn(), drawImage: vi.fn() }),
    toDataURL: vi.fn(() => 'preview') }
  vi.stubGlobal('document', { createElement: () => canvas })
  const file = new File(['sample'], 'a.jpg', { type: 'image/jpeg' })
  expect(await preparePhoto(file)).toBe('preview')
  expect(canvas).toMatchObject({ width: 384, height: 192 })
  expect(canvas.toDataURL).toHaveBeenCalledWith('image/jpeg', 0.82)
  await expect(preparePhoto(file)).rejects.toThrow(/Cannot read/)
  expect(release).toHaveBeenCalledTimes(2)
})
