import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { progress, readProgress } from './onboarding'

export function useConfirmation() {
  const [until, setUntil] = useState(() => Number(readProgress('resend')))
  const [now, setNow] = useState(Date.now)
  const remaining = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    if (!until || until <= Date.now()) {
      return
    }
    const timer = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= until) {
        clearInterval(timer)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [until])
  function cooldown() {
    const time = Date.now()
    setNow(time)
    setUntil(time + 60_000)
    progress('resend', String(time + 60_000))
  }
  async function resend(email: string) {
    if (!email || remaining) {
      return 'Wait before requesting another confirmation.'
    }
    cooldown()
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin + '/login' },
      })
      return error ? 'Could not send a confirmation. Check the address and try again later.' : null
    } catch {
      return 'Reconnect before requesting another email.'
    }
  }
  return { remaining, cooldown, resend }
}
