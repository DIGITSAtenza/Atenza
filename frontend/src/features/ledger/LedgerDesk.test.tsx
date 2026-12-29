// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { project } from '../../../../shared/ledger'
import { sampleBook } from '../../lib/financeSample'
import { LedgerDesk } from './LedgerDesk'

it('preserves cancelled and unsaved cash amounts and resets only on acknowledgment', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  const send = vi.fn(async (_commands: unknown[], _saved?: (id: string) => void) => {})
  try {
    await act(async () => root.render(
      <LedgerDesk view={project(sampleBook(), '9999004')} send={send} fail={vi.fn()} />,
    ))
    const input = container.querySelector<HTMLInputElement>('[name="amount"]')
    if (!input?.form) { throw Error('Missing cash form') }
    const form = input.form
    input.value = '500'
    await act(async () => form.requestSubmit())
    expect(send).not.toHaveBeenCalled()
    expect(input.value).toBe('500')
    await act(async () => form.requestSubmit())
    expect(send).toHaveBeenCalledOnce()
    expect(input.value).toBe('500')
    await act(async () => send.mock.calls[0][1]?.('saved:1'))
    expect(input.value).toBe('')
  } finally {
    act(() => root.unmount())
    container.remove()
    confirm.mockRestore()
    vi.unstubAllGlobals()
  }
})
