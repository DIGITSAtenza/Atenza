import { describe, expect, it, vi } from 'vitest'
import { csvCell, downloadBlob, escapeHtml } from './reports'

describe('report helpers', () => {
  it('escapes all five special HTML characters', () => {
    expect(escapeHtml(`A&B <C> "D" 'E' — Ñino`)).toBe(
      'A&amp;B &lt;C&gt; &quot;D&quot; &#39;E&#39; — Ñino',
    )
    expect(escapeHtml('')).toBe('')
  })

  it('quotes CSV cells and escapes embedded double quotes', () => {
    expect(csvCell(' Santos, "Ana" ')).toBe('" Santos, ""Ana"" "')
    expect(csvCell(null)).toBe('""')
  })

  it('revokes object URL even if anchor click throws', () => {
    const createObjectURL = vi.fn(() => 'blob:atenza-test')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const click = vi.fn(() => {
      throw new Error('click blocked')
    })
    vi.stubGlobal('document', {
      createElement: () => ({ href: '', download: '', click }),
    })
    try {
      expect(() => downloadBlob(new Blob(['a,b']), 'report.csv')).toThrow('click blocked')
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:atenza-test')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
