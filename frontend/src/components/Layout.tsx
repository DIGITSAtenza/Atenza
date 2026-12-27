import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import {
  canAccessAdminPanel,
  canUseOfficerTools,
  fullName,
  isRepresentativeOnly,
  isSuperAdmin,
} from '../lib/types'

import {
  Archive, Bell, Building2, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardCheck, Download, House, LayoutDashboard, LogOut, Megaphone, Menu,
  Plus, QrCode, ScanLine, Search, Settings, ShieldCheck, UserRoundCog,
  Volume2, VolumeOff, Wallet, X,
} from 'lucide-react'
import ThemeToggle from './ThemeToggle'

const BGM_SRC = '/sound/UI%20sfx/8BIT%20BGM.mp3'
const BGM_KEY = 'digits-background-music-muted'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface OrgOption {
  id: number
  name: string
  slug: string
  is_active: boolean
  is_admin: boolean
  current: boolean
}

// Route changes remount this layout. Reuse only the current profile's display data.
const badges = new WeakMap<object, { value: number; checked: number }>()
const organizationLists = new WeakMap<object, { rows: OrgOption[]; expires: number }>()

export default function Layout({ children }: { children: ReactNode }) {
  const { profile, roles, signOut, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [unread, setUnread] = useState(0)
  const [orgs, setOrgs] = useState<OrgOption[]>([])
  const [currentOrgId, setCurrentOrgId] = useState<number | null>(null)
  const [switchingOrg, setSwitchingOrg] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem(BGM_KEY) !== 'false'
  })
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null)
  const [isIos, setIsIos] = useState(false)
  const [offline, setOffline] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const startedRef = useRef(false)

  // Spread periodic requests out after a group signs in at the same time.
  useEffect(() => {
    setUnread(0)
    if (!profile) return
    const pid = profile.id
    const orgId = profile.org_id
    let active = true
    let busy = false
    const badge = badges.get(profile) ?? { value: 0, checked: 0 }
    badges.set(profile, badge)
    setUnread(badge.value)
    let timer: number | undefined
    function schedule() {
      window.clearTimeout(timer)
      if (!active || document.hidden || !navigator.onLine || busy) return
      const delay = Math.max(0, badge.checked + 60_000 - Date.now())
      timer = window.setTimeout(count, delay + (badge.checked ? Math.random() * 5000 : 0))
    }
    async function count() {
      if (!active || document.hidden || !navigator.onLine || busy) return
      busy = true
      const checked = Date.now()
      try {
        const { count, error } = await supabase.from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('org_id', orgId).eq('user_id', pid).eq('is_read', 0)
        if (active) {
          badge.checked = checked
          if (!error) {
            badge.value = count ?? 0
            setUnread(badge.value)
          }
        }
      } finally {
        busy = false
        schedule()
      }
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener('online', schedule)
    window.addEventListener('offline', schedule)
    window.addEventListener('atenza:notifications-read', count)
    return () => {
      active = false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
      document.removeEventListener('online', schedule)
      document.removeEventListener('offline', schedule)
      window.removeEventListener('atenza:notifications-read', count)
    }
  }, [profile])

  // -- organization switcher
  useEffect(() => {
    if (!profile) {
      setOrgs([])
      setCurrentOrgId(null)
      return
    }
    let active = true
    void (async () => {
      const cached = organizationLists.get(profile)
      let rows: OrgOption[]
      if (cached && cached.expires > Date.now()) {
        rows = cached.rows
      } else {
        const { data, error } = await supabase.rpc('list_my_organizations')
        if (!active || error || !Array.isArray(data)) return
        rows = data as OrgOption[]
        organizationLists.set(profile, { rows, expires: Date.now() + 60_000 })
      }
      setOrgs(rows)
      setCurrentOrgId(rows.find((o) => o.current)?.id ?? rows[0]?.id ?? null)
    })()
    return () => {
      active = false
    }
  }, [profile])

  async function switchOrg(orgId: number) {
    if (orgId === currentOrgId) return
    setSwitchingOrg(true)
    const { error } = await supabase.rpc('switch_org', { p_org_id: orgId })
    if (error) {
      setSwitchingOrg(false)
      window.alert(error.message)
      return
    }
    setCurrentOrgId(orgId)
    await refreshProfile()
    window.location.assign('/')
  }

  useEffect(() => {
    document.body.classList.add('app-authenticated')
    return () => document.body.classList.remove('app-authenticated')
  }, [])

  useEffect(() => {
    setDrawerOpen(false)
    setAccountOpen(false)
  }, [location.key])

  useEffect(() => {
    if (!drawerOpen && !accountOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false)
        setAccountOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen, accountOpen])

  // -- offline banner
  useEffect(() => {
    function update() {
      const isOffline = !navigator.onLine
      setOffline(isOffline)
      document.documentElement.setAttribute('data-offline', isOffline ? '1' : '0')
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    update()
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  // -- PWA install prompt (beforeinstallprompt + iOS fallback)
  useEffect(() => {
    const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent)
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    if (standalone) return
    setIsIos(ios)
    function onPrompt(event: Event) {
      event.preventDefault()
      setInstallEvent(event as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', () => setInstallEvent(null))
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  // -- background music: start on first gesture unless the user muted it
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = 0.15
    audio.loop = true
    audio.muted = muted
    function start() {
      const el = audioRef.current
      if (!el || startedRef.current) return
      startedRef.current = true
      if (!el.muted) el.play().catch(() => undefined)
    }
    function pauseWhenHidden() {
      const el = audioRef.current
      if (!el) return
      if (document.hidden) el.pause()
      else if (!el.muted) el.play().catch(() => undefined)
    }
    document.addEventListener('pointerdown', start, { once: true })
    document.addEventListener('keydown', start, { once: true })
    document.addEventListener('visibilitychange', pauseWhenHidden)
    return () => {
      document.removeEventListener('pointerdown', start)
      document.removeEventListener('keydown', start)
      document.removeEventListener('visibilitychange', pauseWhenHidden)
    }
  }, [])

  function toggleMusic() {
    const next = !muted
    setMuted(next)
    localStorage.setItem(BGM_KEY, String(next))
    const audio = audioRef.current
    if (!audio) return
    audio.muted = next
    if (!next) {
      startedRef.current = true
      audio.play().catch(() => undefined)
    }
  }

  async function install() {
    if (installEvent) {
      await installEvent.prompt()
      await installEvent.userChoice
      setInstallEvent(null)
      return
    }
    if (isIos) window.alert('In Safari, tap Share, then Add to Home Screen.')
  }

  async function logout() {
    const error = await signOut()
    if (error) {
      window.alert(error)
      return
    }
    navigate('/login', { replace: true })
  }

  const representativeOnly = isRepresentativeOnly(profile, roles)
  const isOfficer = canUseOfficerTools(profile, roles)
  const canAccessAdmin = canAccessAdminPanel(profile, roles)
  const superAdmin = isSuperAdmin(profile)
  const repMode = (typeof window !== 'undefined' && localStorage.getItem('repMode')) || 'officer'
  const accessLabel = canAccessAdmin ? 'ADMIN' : isOfficer ? 'OFFICER' : representativeOnly ? 'REPRESENTATIVE' : 'STUDENT'
  const currentOrgName = orgs.find((o) => o.id === currentOrgId)?.name
  const initials = `${profile?.first_name?.[0] ?? ''}${profile?.last_name?.[0] ?? ''}`
  const avatar = (
    <span className="campus-avatar">
      {profile?.photo ? <img src={profile.photo} alt="" loading="lazy" decoding="async" /> : initials}
    </span>
  )
  const today = new Date().toLocaleDateString('en-PH', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
  })

  const personalLinks = (
    <>
      <NavLink to="/" end className="campus-navlink"><LayoutDashboard />Dashboard</NavLink>
      <NavLink to="/my-qr" className="campus-navlink"><QrCode />My QR code</NavLink>
      {isOfficer && <NavLink to="/scan" className="campus-navlink"><ScanLine />Scan</NavLink>}
      {isOfficer && <NavLink to="/offline#reviews" className="campus-navlink"><ClipboardCheck />Scan Reviews</NavLink>}
      <NavLink to="/announcements" className="campus-navlink"><Megaphone />Announcements</NavLink>
      <NavLink to="/notifications" className="campus-navlink"><Bell />Notifications</NavLink>
      {import.meta.env.VITE_FINANCE_FOUNDATIONS === 'true' && (
        <NavLink to="/finance" className="campus-navlink"><Wallet />Finance</NavLink>
      )}
      <NavLink to="/sanctions" className="campus-navlink"><Wallet />Sanctions</NavLink>
      <NavLink to="/settings" className="campus-navlink"><Settings />Settings</NavLink>
    </>
  )
  const managementLinks = (
    <>
      {isOfficer && <NavLink to="/officer" className="campus-navlink"><UserRoundCog />Officer hub</NavLink>}
      {isOfficer && <NavLink to="/analytics" className="campus-navlink"><ChartNoAxesCombined />Analytics</NavLink>}
      {isOfficer && <NavLink to="/archive" className="campus-navlink"><Archive />Archive</NavLink>}
      {canAccessAdmin && <NavLink to="/admin" className="campus-navlink"><ShieldCheck />Admin</NavLink>}
      {superAdmin && <NavLink to="/super-admin" className="campus-navlink"><Building2 />Super Admin</NavLink>}
    </>
  )
  const tabs: Array<{ label: string; to: string; Icon: typeof House; qr?: boolean }> = [
    { label: 'Home', to: '/', Icon: House },
    { label: 'Events', to: '/events', Icon: CalendarDays },
    { label: 'QR', to: representativeOnly || isOfficer ? '/scan' : '/my-qr', Icon: QrCode, qr: true },
    { label: 'Finance', to: import.meta.env.VITE_FINANCE_FOUNDATIONS === 'true' ? '/finance' : '/sanctions', Icon: Wallet },
    { label: 'Menu', to: '/settings', Icon: Menu },
  ]
  const isTabActive = (tab: typeof tabs[number]) => {
    if (tab.label === 'Home') return location.pathname === '/' || location.pathname === '/officer'
    if (tab.label === 'QR') return ['/my-qr', '/generate-qr', '/scan', '/offline'].includes(location.pathname)
    if (tab.label === 'Menu') return ['/settings', '/admin', '/super-admin', '/notifications'].includes(location.pathname)
    return location.pathname.startsWith(tab.to)
  }

  const rail = (
    <>
      <Link to="/settings" className="campus-profile">
        {avatar}
        <span>
          <b>{fullName(profile)}</b>
          <small>{roles.join(', ') || accessLabel.toLowerCase()}</small>
        </span>
        <ChevronRight size={18} />
      </Link>
      <div className="campus-rule" />
      <h3>My shortcuts</h3>
      <NavLink to="/announcements" className="campus-navlink"><Search />Search Atenza</NavLink>
      {representativeOnly ? (
        <>
          <button
            type="button"
            className="campus-navlink"
            aria-pressed={repMode === 'student'}
            onClick={() => {
              const next = repMode === 'officer' ? 'student' : 'officer'
              localStorage.setItem('repMode', next)
              navigate(next === 'officer' ? '/scan' : '/')
            }}
          >
            {repMode === 'student' ? 'OFFICER MODE' : 'STUDENT MODE'}
          </button>
          <NavLink to="/scan" className="campus-navlink"><ScanLine />Scan</NavLink>
          {repMode === 'student' && (
            <>
              <NavLink to="/announcements" className="campus-navlink"><Megaphone />Announcements</NavLink>
              <NavLink to="/my-qr" className="campus-navlink"><QrCode />My QR code</NavLink>
            </>
          )}
        </>
      ) : personalLinks}
      {managementLinks && (
        <>
          <div className="campus-rule" />
          <h3>Management</h3>
          {managementLinks}
        </>
      )}
      <div className="campus-rule" />
      <h3>My organization</h3>
      <button type="button" className="campus-profile" onClick={() => navigate('/settings')}>
        <img className="campus-org" src="/img/digits-nav-logo.svg" alt="" />
        <span>
          <b>{currentOrgName || 'DIGITS'}</b>
          <small>{today}</small>
        </span>
      </button>
      {orgs.length > 1 && (
        <select
          className="campus-navlink"
          aria-label="Switch organization"
          value={currentOrgId ?? ''}
          disabled={switchingOrg}
          onChange={(e) => void switchOrg(Number(e.target.value))}
        >
          {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
      {(installEvent || isIos) && (
        <button type="button" className="campus-navlink" onClick={() => void install()}>
          <Download /> Install app
        </button>
      )}
      <div className="campus-rule" />
      <button type="button" className="campus-navlink" onClick={toggleMusic}>
        {muted ? <VolumeOff /> : <Volume2 />}
        {muted ? 'Unmute background music' : 'Mute background music'}
      </button>
      <button type="button" className="campus-navlink" onClick={() => void logout()}>
        <LogOut /> Sign out
      </button>
    </>
  )

  return (
    <>
      <a href="#main" className="skip-link">Skip to main content</a>
      <audio ref={audioRef} src={BGM_SRC} preload="none" loop />

      <header className="campus-header">
        <div className="campus-header__inner">
          <div className="campus-brandarea">
            <button
              type="button"
              className="campus-menu-toggle"
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Menu />
            </button>
            <Link to="/" className="campus-brand" aria-label="Atenza home">
              <img src="/atenza.svg" alt="" />
              <span className="campus-wordmark">Atenza</span>
            </Link>
            <Link to="/announcements" className="campus-search" aria-label="Search announcements">
              <Search size={18} />
              <span>Search Atenza</span>
            </Link>
          </div>

          <nav className="campus-nav" aria-label="Main">
            {tabs.map((tab) => {
              const Icon = tab.Icon
              const active = isTabActive(tab)
              return (
                <Link
                  key={tab.label}
                  to={tab.to}
                  title={tab.label}
                  aria-current={active ? 'page' : undefined}
                  className={tab.qr ? 'qr-tab' : undefined}
                >
                  <span><Icon /></span>
                  {tab.label}
                </Link>
              )
            })}
          </nav>

          <div className="campus-tools">
            {isOfficer && (
              <Link to="/officer" className="campus-round" aria-label="Officer hub"><Plus /></Link>
            )}
            <span className="campus-round" style={{ padding: 0, borderRadius: '50%' }}>
              <ThemeToggle />
            </span>
            <Link
              to="/notifications"
              className="campus-round"
              aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            >
              <Bell />
              {unread > 0 && <i>{unread > 99 ? '99+' : unread}</i>}
            </Link>
            <button
              type="button"
              className="campus-account"
              aria-label="My profile"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen(!accountOpen)}
            >
              {avatar}
              <ChevronDown size={15} />
            </button>
            {accountOpen && (
              <div className="campus-panel" style={{ position: 'absolute', top: 62, right: 12, zIndex: 130, width: 220, padding: 12 }}>
                <strong>{fullName(profile)}</strong>
                <small className="muted" style={{ display: 'block', margin: '2px 0 10px' }}>{roles.join(', ') || accessLabel.toLowerCase()}</small>
                <Link to="/settings" className="campus-navlink"><Settings />Settings</Link>
                <button type="button" className="campus-navlink" onClick={() => void logout()}><LogOut />Sign out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="campus-workspace">
        <aside className="campus-left" aria-label="Shortcuts">{rail}</aside>
        <main id="main" tabIndex={-1} className="campus-main">
          {children}
        </main>
        <aside className="campus-right" aria-label="Organization updates">
          <div className="campus-panel">
            <h3>Upcoming events</h3>
            <Link to="/events" className="campus-event">
              <CalendarDays />
              <span><b>Event calendar</b><small>View activities and sessions</small></span>
            </Link>
            <Link to="/announcements" className="campus-event">
              <Megaphone />
              <span><b>Announcements</b><small>Official updates from DIGITS</small></span>
            </Link>
            <Link to="/notifications" className="campus-event">
              <Bell />
              <span><b>Notifications</b><small>{unread > 0 ? `${unread} unread` : 'You are all caught up'}</small></span>
            </Link>
          </div>
        </aside>
      </div>

      <footer className="campus-shell-footer">© 2026 DIGITS Organization · QR Attendance System</footer>

      {drawerOpen && (
        <div className="campus-drawer" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="campus-drawer__backdrop" onClick={() => setDrawerOpen(false)} />
          <div className="campus-drawer__panel">
            <div className="line" style={{ marginBottom: 12 }}>
              <strong>{currentOrgName || 'DIGITS'}</strong>
              <button type="button" className="campus-round" aria-label="Close menu" onClick={() => setDrawerOpen(false)}><X /></button>
            </div>
            {rail}
          </div>
        </div>
      )}

      {offline && (
        <div id="offlineBanner" className="offline-banner" role="status">
          Offline — scans will be queued locally
        </div>
      )}
      <div id="toastRegion" className="toast-region" aria-live="polite" aria-atomic="true" />
    </>
  )
}
