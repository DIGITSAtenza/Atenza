import { useEffect, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { SecuritySection } from '../features/account-settings/SecuritySection'
import { ProfileSection } from '../features/account-settings/ProfileSection'
import { PhotoSection } from '../features/account-settings/PhotoSection'

function themePreference() {
  try { return localStorage.getItem('atenza-theme') ?? 'system' } catch { return 'system' }
}

function Appearance() {
  const [choice, setChoice] = useState(themePreference)
  useEffect(() => {
    const sync = () => setChoice(themePreference())
    window.addEventListener('storage', sync)
    window.addEventListener('atenza:theme', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('atenza:theme', sync)
    }
  }, [])
  function choose(value: string) {
    setChoice(value)
    const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    document.documentElement.dataset.theme = value === 'system' ? system : value
    try { localStorage.setItem('atenza-theme', value) } catch { /* Session only. */ }
  }
  return <section className="task-paper">
    <h2>Appearance</h2>
    <div className="theme-options" role="group" aria-label="Appearance">
      {[{ value: 'system', Icon: Monitor }, { value: 'light', Icon: Sun }, { value: 'dark', Icon: Moon }].map(({ value, Icon }) =>
        <button key={value} type="button" onClick={() => choose(value)} aria-pressed={choice === value}><Icon aria-hidden="true" />{value}</button>)}
    </div>
  </section>
}

export default function SettingsPage() {
  const { user, profile, recovery } = useAuth()
  if (recovery) { return <Navigate to="/reset-password" replace /> }
  return profile && user ? <Settings key={user.id + ':' + profile.id + ':' + profile.org_id} /> : null
}

function Settings() {
  const [section, setSection] = useState('Profile')
  return (
    <div className="campus-task campus-settings">
      <h1>Settings</h1>
      <div role="group" className="task-tabs" aria-label="Settings sections">
        {['Profile', 'Photo', 'Security', 'Appearance'].map(s => (
          <button key={s} type="button" aria-pressed={s === section} onClick={() => setSection(s)}>
            {s}
          </button>
        ))}
      </div>
      {section === 'Appearance' && <Appearance />}
      <div className="settings-grid" hidden={section !== 'Profile'}><ProfileSection /></div>
      <div className="settings-card" hidden={section !== 'Photo'}><PhotoSection /></div>
      <div className="settings-card" hidden={section !== 'Security'}><SecuritySection /></div>
    </div>
  )
}
