// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { summary } from './fixtures.test-data'
import { useFinancialAssessments } from './useFinancialAssessments'
import { load, save } from './operations'

const store = vi.hoisted(() => {
  let revision = 0
  const listeners = new Set<() => void>()
  return {
    revision: () => revision,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    financialChange: vi.fn(() => {
      revision++
      for (const listener of listeners) { listener() }
    }),
  }
})
vi.mock('../attendance-reviews/ReviewProvider', () => ({ useReviews: () => store }))
vi.mock('./operations', () => ({ load: vi.fn(), save: vi.fn() }))

let state: ReturnType<typeof useFinancialAssessments>
let root: ReturnType<typeof createRoot>
function Harness({ org }: { org: number }) {
  const result = useFinancialAssessments(org)
  useLayoutEffect(() => { state = result })
  return null
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(load).mockResolvedValue(summary)
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Harness org={1} key={1} />))
})
afterEach(() => {
  act(() => root.unmount())
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it('submits once and retains a confirmed outcome when refresh fails', async () => {
  vi.mocked(save).mockResolvedValue(3)
  vi.mocked(load).mockRejectedValueOnce(Error())
  act(() => state.submit('open'))
  await act(async () => { await Promise.all([state.confirm(), state.confirm()]) })
  expect(save).toHaveBeenCalledOnce()
  expect(store.financialChange).toHaveBeenCalledOnce()
  expect(state.message).toContain('3')
  expect(state.recovery).toBe('saved')
  await act(state.refresh)
  expect(state.busy).toBe(false)
})
it('blocks uncertain outcomes until refresh and explicit review', async () => {
  vi.mocked(save).mockRejectedValue(Error())
  act(() => state.submit('open'))
  await act(state.confirm)
  expect(state.recovery).toBe('unknown')
  act(() => state.acknowledge())
  expect(state.busy).toBe(true)
  await act(state.refresh)
  expect(state.recovery).toBe('review')
  act(() => state.acknowledge())
  expect(state.busy).toBe(false)
  expect(save).toHaveBeenCalledOnce()
})
it('ignores an old organization response after switching', async () => {
  let finish!: (data: typeof summary) => void
  vi.mocked(load).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  act(() => { void state.refresh() })
  vi.mocked(load).mockResolvedValueOnce({ ...summary, periods: [] })
  await act(async () => root.render(<Harness org={2} key={2} />))
  await act(async () => finish(summary))
  expect(state.period).toBeUndefined()
})

it('keeps the newest summary when reads finish in reverse order', async () => {
  let finish!: (data: typeof summary) => void
  vi.mocked(load).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  act(() => { void state.refresh() })
  vi.mocked(load).mockResolvedValueOnce({ ...summary, campaigns: [] })
  await act(state.refresh)
  await act(async () => finish(summary))
  expect(state.campaigns).toEqual([])
})

it('retains a proposal after rejection and clears it only after a confirmed save', async () => {
  const form = document.createElement('form')
  const fields = { event: 'event', kind: 'required', audience: 'everyone', amount: '50', deadline: summary.today }
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input')
    input.name = name
    input.value = value
    form.append(input)
  }
  vi.mocked(save).mockResolvedValueOnce('Collection already exists.').mockResolvedValueOnce(0)
  act(() => state.submit('propose', undefined, form))
  await act(state.confirm)
  expect(state.error).toContain('already exists')
  expect(new FormData(form).get('amount')).toBe('50')
  act(() => state.submit('propose', undefined, form))
  await act(state.confirm)
  expect(new FormData(form).get('amount')).toBe('')
  expect(state.message).toContain('Proposal submitted')
  expect(store.financialChange).not.toHaveBeenCalled()
})
