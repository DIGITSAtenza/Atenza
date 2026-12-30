// Signals are scoped to one account and never carry profile or form contents.
export function workspaceChannel(account: string, receive: (phase: 'start' | 'finish') => void, dirty: () => boolean) {
  const key = 'atenza:workspace:' + account
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(key)
  // A suspended tab can miss broadcast messages while in the back/forward cache.
  const revisionKey = key + ':revision'
  function revision() {
    try { return localStorage.getItem(revisionKey) } catch { return null }
  }
  let seen = revision()
  function resume() {
    if (revision() !== seen) { accept('finish') }
  }
  let closed = false
  let refused = false
  let probing = false

  function send(phase: 'start' | 'finish' | 'probe' | 'busy') {
    if (closed) { return }
    if (phase === 'finish') {
      try {
        localStorage.setItem(revisionKey, crypto.randomUUID())
        seen = revision()
      } catch { /* BroadcastChannel still works without local storage. */ }
    }
    if (channel) { channel.postMessage(phase); return }
    try { localStorage.setItem(key, phase + ':' + crypto.randomUUID()) } catch { /* Storage disabled. */ }
  }
  function accept(value: unknown) {
    if (value === 'finish') { seen = revision() }
    if (value === 'probe' && dirty()) { send('busy') }
    if (value === 'busy' || value === 'start') { refused = true }
    if (value === 'start' || value === 'finish') { receive(value) }
  }
  function storage(event: StorageEvent) {
    if (event.key === key) { accept(event.newValue?.split(':')[0]) }
  }
  window.addEventListener('pageshow', resume)
  window.addEventListener('focus', resume)
  if (channel) { channel.onmessage = event => accept(event.data) }
  else { window.addEventListener('storage', storage) }

  async function request(start: () => Promise<void>, blocked: () => void) {
    if (closed || probing) { return }
    probing = true
    try {
      const check = async () => {
        refused = false
        send('probe')
        await new Promise<void>(resolve => { setTimeout(resolve, 200) })
        if (closed) { return }
        if (refused) { blocked(); return }
        await start()
      }
      if (navigator.locks) {
        await navigator.locks.request(key, { ifAvailable: true }, async lock => {
          if (lock) { await check() } else if (!closed) { blocked() }
        })
      } else { await check() }
    } finally {
      probing = false
    }
  }

  return {
    send, request,
    close() {
      closed = true
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('focus', resume)
      channel?.close()
      window.removeEventListener('storage', storage)
    },
  }
}
