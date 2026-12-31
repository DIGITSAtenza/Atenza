// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { post, project } from '../../../../shared/ledger'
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

it('reports released papers without current clearance and hides completed workflow actions', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    const book = sampleBook()
    const actLog = (actor: string, cmd: Parameters<typeof post>[2]) =>
      post(book, actor, cmd, `req-${book.log.length + 1}`, new Date().toISOString())
    const pay = actLog('9999004', { action: 'cash', student: '9999001', cents: 20_000 })
    actLog('9999006', { action: 'release', student: '9999001', period: '2026 first' })
    const rev = actLog('9999004', { action: 'reverse', parent: pay.id, note: 'Wrong bill' })
    actLog('9999004', { action: 'endorse', parent: rev.id, note: 'Checked' })

    // Treasurer (endorser) should not see Final approval on their own endorsed reversal, nor Refund/Reverse on adjusted payment.
    await act(async () => root.render(
      <LedgerDesk view={project(book, '9999004')} send={vi.fn()} fail={vi.fn()} />,
    ))
    const clickTab = (label: string) => {
      const btn = Array.from(container.querySelectorAll<HTMLButtonElement>('.ledger-tools button'))
        .find((b) => b.textContent === label)
      if (!btn) { throw Error(`Missing tab ${label}`) }
      act(() => btn.click())
    }
    clickTab('Cases')
    expect(container.textContent).toContain('Awaiting second finance officer.')
    expect(container.textContent).not.toContain('Final approval')

    clickTab('Activity')
    expect(container.textContent).not.toContain('Refund')
    expect(container.textContent).not.toContain('Reverse')

    // Approve reversal as Auditor -> paper is still released but no longer cleared; close and sign semester.
    actLog('9999005', { action: 'approve', parent: rev.id, note: 'Approved' })
    const close = actLog('9999004', { action: 'close', period: '2026 first', note: 'End of sem' })
    actLog('9999005', { action: 'sign', period: '2026 first', parent: close.id, note: 'Audited' })

    await act(async () => root.render(
      <LedgerDesk key="after-close" view={project(book, '9999005')} send={vi.fn()} fail={vi.fn()} />,
    ))
    clickTab('Reports')
    expect(container.textContent).toContain('0 cleared · 1 released · 1 released without current clearance')

    clickTab('Turnover')
    expect(container.textContent).toContain('Semester closed and signed.')
    expect(container.textContent).not.toContain('Sign closure')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
