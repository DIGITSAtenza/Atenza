import { Moon, Sun } from 'lucide-react'

function toggleTheme() {
  const root = document.documentElement
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
  root.dataset.theme = next
  try { localStorage.setItem('atenza-theme', next) } catch { /* Session only. */ }
  window.dispatchEvent(new Event('atenza:theme'))
}

export default function ThemeToggle({ showLabel = false }: { showLabel?: boolean }) {
  return (
    <button type="button" className={showLabel ? 'campus-navlink theme-toggle' : 'nav-tool theme-toggle'}
      aria-label={showLabel ? undefined : 'Switch between light and dark mode'} onClick={toggleTheme}>
      <span className="to-dark"><Moon aria-hidden="true" />{showLabel && 'Use dark mode'}</span>
      <span className="to-light"><Sun aria-hidden="true" />{showLabel && 'Use light mode'}</span>
    </button>
  )
}
