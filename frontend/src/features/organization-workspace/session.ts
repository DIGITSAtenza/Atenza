import type { UserProfile } from '../../lib/types'
import { observeDrafts } from './drafts'
import { switchWorkspace } from './operations'
import { createWorkspaceStore } from './store'
import { workspaceChannel } from './synchronization'

interface Actions {
  refresh: () => Promise<UserProfile | void>
  home: () => void
}

export function workspaceSession(account: string) {
  let actions: Actions | undefined
  let channel: ReturnType<typeof workspaceChannel> | undefined
  let drafts: ReturnType<typeof observeDrafts> | undefined
  const store = createWorkspaceStore({
    switchTo: switchWorkspace,
    async refresh() {
      const next = await actions?.refresh()
      if (!next || next.auth_user_id !== account || !navigator.onLine) { return undefined }
      return next.workspaces
    },
    signal: phase => channel?.send(phase),
    home() {
      drafts?.clear()
      actions?.home()
    },
  })
  return {
    store,
    bind(next: Actions) { actions = next },
    dirty: () => drafts?.dirty(),
    request: (start: () => Promise<void>, blocked: () => void) => channel?.request(start, blocked),
    start() {
      drafts = observeDrafts()
      channel = workspaceChannel(account, store.remote, drafts.dirty)
      return () => {
        channel?.close()
        drafts?.close()
        store.dispose()
      }
    },
  }
}
