// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { workspaceChannel } from './synchronization'
import { observeDrafts } from './drafts'

const signal = (key: string, phase: string) => window.dispatchEvent(new StorageEvent('storage',
    { key: 'atenza:workspace:' + key, newValue: phase + ':nonce' }))

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('scopes storage signals to one account and refuses switches when another tab reports edits', async () => {
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.useFakeTimers()
  const receive = vi.fn()
  const sync = workspaceChannel('a', receive, () => false)
  signal('b', 'start')
  expect(receive).not.toHaveBeenCalled()
  signal('a', 'start')
  expect(receive).toHaveBeenCalledWith('start')
  const start = vi.fn()
  const blocked = vi.fn()
  const request = sync.request(start, blocked)
  signal('a', 'busy')
  await vi.advanceTimersByTimeAsync(250)
  await request
  expect(blocked).toHaveBeenCalledOnce()
  expect(start).not.toHaveBeenCalled()
  sync.close()
  signal('a', 'finish')
  expect(receive).toHaveBeenCalledOnce()
})

it('forgets reset forms and detached controls without storing their values', () => {
  const edits = observeDrafts()
  const main = document.createElement('main')
  const form = document.createElement('form')
  const input = document.createElement('input')
  form.append(input)
  main.append(form)
  document.body.append(main)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(edits.dirty()).toBe(true)
  form.reset()
  expect(edits.dirty()).toBe(false)
  input.dispatchEvent(new Event('change', { bubbles: true }))
  main.remove()
  expect(edits.dirty()).toBe(false)
  edits.close()
})

it('revalidates a resumed tab once when it missed a switch', () => {
  const receive = vi.fn()
  const sync = workspaceChannel('resume', receive, () => false)
  localStorage.setItem('atenza:workspace:resume:revision', 'changed')
  window.dispatchEvent(new Event('pageshow'))
  window.dispatchEvent(new Event('focus'))
  expect(receive).toHaveBeenCalledExactlyOnceWith('finish')
  sync.close()
  localStorage.removeItem('atenza:workspace:resume:revision')
})
