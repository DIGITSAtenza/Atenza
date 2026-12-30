// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createWorkspaceStore } from './store'
import type { Workspace } from './model'

const target = { id: 2, name: 'Club', current: false, is_active: true, is_admin: false }
const rows = [{ ...target, current: true }]
function setup() {
  const services = {
    home: vi.fn(), signal: vi.fn(), switchTo: vi.fn().mockResolvedValue('confirmed'),
    refresh: vi.fn().mockResolvedValue(rows),
  }
  return { ...services, store: createWorkspaceStore(services) }
}

it('ignores inactive, current, offline and duplicate selections', async () => {
  const { store, switchTo, home } = setup()
  await store.select({ ...target, is_active: false })
  await store.select(rows[0])
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await store.select(target)
  online.mockRestore()
  expect(switchTo).not.toHaveBeenCalled()
  const first = store.select(target)
  expect(store.snapshot().phase).toBe('checking')
  await Promise.all([first, store.select(target)])
  expect(switchTo).toHaveBeenCalledOnce()
  expect(home).toHaveBeenCalledOnce()
  expect(store.snapshot().message).toContain('Club')
})

it('blocks after failed verification and retries only the read', async () => {
  const { store, switchTo, home, refresh } = setup()
  refresh.mockRejectedValueOnce(Error('offline'))
  await store.select(target)
  expect(store.snapshot().phase).toBe('blocked')
  expect(home).not.toHaveBeenCalled()
  await store.retry()
  expect(store.snapshot().phase).toBe('ready')
  expect(switchTo).toHaveBeenCalledOnce()
})

it('reconciles uncertain and rejected outcomes with authoritative membership', async () => {
  const { store, switchTo, refresh } = setup()
  switchTo.mockResolvedValueOnce('uncertain').mockResolvedValueOnce('rejected')
  refresh.mockResolvedValue([{ ...target, id: 1, current: true, name: 'Original' }])
  await store.select(target)
  expect(store.snapshot().message).toContain('Original')
  await store.select(target)
  expect(store.snapshot().message).toContain('declined')
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('discards stale responses across transitions and disposal', async () => {
  const { store, refresh, home } = setup()
  let finish!: (value: Workspace[]) => void
  refresh.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const first = store.retry()
  store.remote('start')
  finish(rows)
  await first
  expect(home).not.toHaveBeenCalled()
  expect(store.snapshot().phase).toBe('checking')
  store.remote('finish')
  store.dispose()
  await Promise.resolve()
  expect(home).not.toHaveBeenCalled()
})
