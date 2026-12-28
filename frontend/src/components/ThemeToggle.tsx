import { Moon, Sun } from 'lucide-react'

function toggleTheme() {
  const root = document.documentElement
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
  root.dataset.theme = next
  try { localStorage.setItem('atenza-theme', next) } catch { /* Session only. */ }
  window.dispatchEvent(new Event('atenza:theme'))
}

export default function ThemeToggle() {
  return (
    <button type="button" className="nav-tool theme-toggle" aria-label="Switch between light and dark mode" onClick={toggleTheme}>
      <span className="to-dark" aria-hidden="true"><Moon /></span>
      <span className="to-light" aria-hidden="true"><Sun /></span>
    </button>
  )
}
