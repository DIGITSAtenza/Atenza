// Schedule from completion. Coalesce reconnects and foreground events during a request.
export function heartbeat(task:(signal:AbortSignal) => Promise<boolean>) {
  let timer:ReturnType<typeof setTimeout> | undefined
  let active:AbortController | undefined
  let stopped = false
  let again = false
  let failures = 0

  async function tick() {
    if (stopped) { return }
    clearTimeout(timer)
    if (active) { again = true; return }
    if (document.hidden || !navigator.onLine) { return }
    active = new AbortController()
    try {
      const ok = await task(active.signal)
      failures = ok ? 0 : Math.min(3,failures+1)
    } catch { failures = Math.min(3,failures+1) }
    active = undefined
    if (stopped) { return }
    timer = setTimeout(trigger,again ? 0 : 15_000 * 2 ** failures)
    again = false
  }
  function trigger() { void tick() }
  window.addEventListener('online',trigger)
  window.addEventListener('pageshow',trigger)
  document.addEventListener('visibilitychange',trigger)
  trigger()
  return {
    trigger,
    stop() {
      stopped = true
      active?.abort()
      clearTimeout(timer)
      window.removeEventListener('online',trigger)
      window.removeEventListener('pageshow',trigger)
      document.removeEventListener('visibilitychange',trigger)
    },
  }
}
