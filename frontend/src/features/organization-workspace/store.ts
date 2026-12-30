import { activeWorkspace } from './model'
import type { Workspace } from './model'
import type { SwitchResult } from './operations'

type State =
  | { phase: 'ready'; message: string }
  | { phase: 'checking'; message: string }
  | { phase: 'blocked'; message: string }

interface Services {
  switchTo: (id: number) => Promise<SwitchResult>
  refresh: () => Promise<Workspace[] | undefined>
  signal: (phase: 'start' | 'finish') => void
  home: () => void
}

export function createWorkspaceStore(services: Services) {
  const listeners = new Set<() => void>()
  let state: State = { phase: 'ready', message: '' }
  let generation = 0
  let writing = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function publish(next: State) {
    state = next
    for (const listener of listeners) { listener() }
  }

  async function reconcile(target?: Workspace, result?: SwitchResult) {
    if (writing) { return }
    clearTimeout(timer)
    const request = ++generation
    publish({ phase: 'checking', message: 'Checking your organization and permissions…' })
    const rows = await services.refresh().catch(() => undefined)
    if (request !== generation) { return }
    if (!rows) {
      publish({ phase: 'blocked', message: result === 'confirmed'
        ? 'Organization changed. Reconnect to verify your access.'
        : 'Could not verify your current organization. Reconnect and retry.' })
      return
    }
    const current = activeWorkspace(rows)
    services.home()
    const changed = current && (!target || target.id === current.id)
    const message = result === 'rejected' ? 'Switch declined. Check your membership and organization status.'
      : !current ? 'Your previous workspace is unavailable.'
      : changed ? 'You’re now in ' + current.name + '.'
      : 'The requested switch was not confirmed. Your current organization is ' + current.name + '.'
    publish({ phase: 'ready', message })
  }

  async function select(target: Workspace) {
    if (writing || state.phase !== 'ready' || target.current || !target.is_active || !navigator.onLine) { return }
    writing = true
    const request = ++generation
    publish({ phase: 'checking', message: 'Switching to ' + target.name + '…' })
    services.signal('start')
    const result = await services.switchTo(target.id).catch(() => 'uncertain' as const)
    if (request !== generation) { return }
    writing = false
    services.signal('finish')
    await reconcile(target, result)
  }

  function remote(phase: 'start' | 'finish') {
    if (writing) { return }
    if (phase === 'finish') { void reconcile(); return }
    generation++
    clearTimeout(timer)
    publish({ phase: 'checking', message: 'Organization changing in another tab…' })
    timer = setTimeout(() => publish({ phase: 'blocked', message: 'Another tab did not confirm the switch. Verify your workspace.' }), 30_000)
  }

  return {
    select, remote, retry: () => reconcile(), snapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    dispose() { generation++; writing = false; clearTimeout(timer) },
  }
}
