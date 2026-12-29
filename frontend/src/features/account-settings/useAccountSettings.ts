import { useLayoutEffect, useRef, useState } from 'react'

export function useOperation() {
  const lock = useRef(false)
  const active = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  function clear() {
    setError('')
    setNotice('')
  }

  async function run(action: () => Promise<string>) {
    if (lock.current) { return }
    lock.current = true
    setBusy(true)
    clear()
    try {
      const result = await action()
      if (active.current) { setNotice(result) }
    } catch (error_) {
      if (active.current) {
        setError(error_ instanceof Error && error_.name === 'Error' ? error_.message : 'Cannot confirm the change. Check your connection and try again.')
      }
    } finally {
      lock.current = false
      if (active.current) { setBusy(false) }
    }
  }
  return { busy, error, notice, run, clear, setError }
}
