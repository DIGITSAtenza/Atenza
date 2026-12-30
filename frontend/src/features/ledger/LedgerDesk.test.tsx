// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { project } from '../../../../shared/ledger'
import { sampleBook } from '../../lib/financeSample'
import { LedgerDesk } from './LedgerDesk'

it('keeps the mobile tool picker in sync with the tools allowed for each role', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    for (const id of ['9999004', '9999001']) {
      await act(async () => root.render(
        <LedgerDesk key={id} view={project(sampleBook(), id)} send={vi.fn()} fail={vi.fn()} />,
      ))
      const picker = container.querySelector<HTMLSelectElement>('.ledger-tool-picker select')
      if (!picker) { throw Error('Missing tool picker') }
      const tools = Array.from(picker.options, (option) => option.value)
      expect(tools).toEqual(Array.from(container.querySelectorAll('.ledger-tools button'), (button) => button.textContent))
      if (id === '9999001') { expect(tools).toEqual(['Accounts', 'Activity']) }
      else { expect(tools).toContain('Permissions') }
      act(() => {
        picker.value = 'Activity'
        picker.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(container.querySelector('.ledger-tools [aria-pressed=true]')?.textContent).toBe('Activity')
      expect(container.querySelector('h2')?.textContent).toBe('Activity & receipts')
    }
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('hides a filtered-out account and resets its cash draft when a different student is selected', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  const send = vi.fn()
  try {
    await act(async () => root.render(
      <LedgerDesk view={project(sampleBook(), '9999004')} send={send} fail={vi.fn()} />,
    ))
    const search = container.querySelector<HTMLInputElement>('input[type=search]')
    const picker = container.querySelector<HTMLSelectElement>('.ledger-lookup select')
    const amount = container.querySelector<HTMLInputElement>('input[name=amount]')
    const breakdown = container.querySelector<HTMLButtonElement>('.ledger-breakdown')
    if (!search || !picker || !amount || !breakdown) { throw Error('Missing account controls') }
    expect(breakdown.getAttribute('aria-expanded')).toBe('false')
    act(() => breakdown.click())
    expect(breakdown.getAttribute('aria-expanded')).toBe('true')
    amount.value = '250'
    const setSearch = (text: string) => act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, text)
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    setSearch('no such person')
    expect(picker.disabled).toBe(true)
    setSearch('Luis')
    expect(picker.disabled).toBe(false)
    expect(picker.value).toBe('')
    expect(container.querySelector('.ledger-account')?.hasAttribute('hidden')).toBe(true)
    expect(amount.closest('[hidden]')).not.toBeNull()
    act(() => {
      picker.value = '9999002'
      picker.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(search.value).toBe('')
    expect(container.querySelector('.ledger-account h2')?.textContent).toBe('Luis Cruz')
    expect(container.querySelector<HTMLInputElement>('input[name=amount]')?.value).toBe('')
    expect(send).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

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
