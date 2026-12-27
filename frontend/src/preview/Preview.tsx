import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import QRCode from 'qrcode'
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  Heart,
  House,
  IdCard,
  Inbox,
  LayoutGrid,
  MapPin,
  Megaphone,
  Menu,
  Monitor,
  Moon,
  Pin,
  Plus,
  QrCode,
  ScanLine,
  Search,
  Settings2,
  Smartphone,
  Sun,
  Tablet,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { post } from '../../../shared/ledger'
import type { Command } from '../../../shared/ledger'
import { events, fixtures, notices, roles, student } from './model'
import type { Notice } from './model'
import Poster from './Poster'
import { Payments, Scanner } from './Operations'
import avatar from './ana.jpg'

const tabs = [
  ['Home', House],
  ['Events', CalendarDays],
  ['QR', QrCode],
  ['Finance', Wallet],
  ['Menu', Menu],
] as const
const filters = ['All', 'Announcements', 'Events', 'Saved']
const devices = [
  ['Desktop', Monitor],
  ['Tablet', Tablet],
  ['Phone', Smartphone],
] as const
const appearances = [
  ['System', Monitor],
  ['Light', Sun],
  ['Dark', Moon],
] as const
const accountIds = [
  '9999001',
  '9999003',
  '9999010',
  '9999006',
  '9999004',
  '9999005',
  '9999011',
  '9999007',
  '9999012',
]
const toggle = (items: string[], key: string) =>
  items.includes(key) ? items.filter((x) => x !== key) : [...items, key]

function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="sheet-name"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          close()
        }
      }}
    >
      <div className="pad stack">
        <div className="line">
          <h2 id="sheet-name">{title}</h2>
          <button type="button" className="round" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function DigitalID({ id, name }: { id: string; name: string }) {
  const [src, setSrc] = useState('')
  const [large, setLarge] = useState(false)
  useEffect(() => {
    void QRCode.toDataURL(`ATENZA-PREVIEW:${id}`, { width: 500, margin: 4 }).then(setSrc)
  }, [id])
  return (
    <div className="identity stack">
      <h2>{name}</h2>
      <p>{id} · DIGITS</p>
      {src && (
        <button
          type="button"
          aria-label="Resize sample QR"
          aria-pressed={large}
          onClick={() => setLarge(!large)}
        >
          <img src={src} alt="Sample student QR code" width={large ? 400 : 246} />
        </button>
      )}
      <strong className="row">
        <BadgeCheck /> Verified member
      </strong>
      <small>Preview ID · Not valid for attendance</small>
    </div>
  )
}

function EventDate({ index }: { index: number }) {
  return (
    <span className="date">
      <small>JAN</small>
      <b>{events[index].day}</b>
    </span>
  )
}

function link(label: string, Icon: LucideIcon, action: () => void, active = false) {
  return (
    <button type="button" className={`navlink ${active ? 'active' : ''}`} onClick={action}>
      <Icon />
      {label}
      <ChevronRight size={16} />
    </button>
  )
}

export default function Preview() {
  const [book, setBook] = useState(fixtures)
  const [role, setRole] = useState('Student')
  const [device, setDevice] = useState('Desktop')
  const [theme, setTheme] = useState(() => localStorage.getItem('atenza-preview-theme') || 'System')
  const [page, setPage] = useState('Home')
  const [sheet, setSheet] = useState('')
  const [filter, setFilter] = useState('All')
  const [saved, setSaved] = useState<string[]>([])
  const [likes, setLikes] = useState<string[]>([])
  const [posts, setPosts] = useState(notices)
  const [inbox, setInbox] = useState<Notice[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [member, setMember] = useState(student)
  const [unread, setUnread] = useState(true)
  const [toast, setToast] = useState('')
  const [section, setSection] = useState('All')
  const [chosen, setChosen] = useState<string[]>([])
  const [positions, setPositions] = useState<Record<string, number>>({})
  const actor = book.people.find((p) => p.id === accountIds[roles.indexOf(role)]) ?? book.people[0]
  const officer = role !== 'Student' && role !== 'Super Administrator'
  const admin = role === 'Administrator' || role === 'President'
  const rep = role.endsWith('Representative')
  const canManage = role !== 'Student'
  const profile = book.people.find((u) => u.id === member) ?? actor
  const event = events[selected]
  const search = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const members = book.people.filter((p) => section === 'All' || p.section === section)
  const name = actor.name
  const avatarIcon =
    actor.id === student ? (
      <img src={avatar.src} className="avatar" alt="" />
    ) : (
      <span className="avatar">
        {name
          .split(' ')
          .map((n) => n[0])
          .join('')}
      </span>
    )
  const orgIcon = <img className="org" src="/img/digits-nav-logo.svg" alt="" />
  const close = () => setSheet('')
  function open(title: string) {
    setQuery('')
    setSheet(title)
  }
  function viewEvent(index: number) {
    setSelected(index)
    open('Event details')
  }
  function navigate(next: string) {
    close()
    const screen = document.getElementById('preview-screen')
    setPositions({ ...positions, [page]: screen?.scrollTop ?? 0 })
    if (next === 'QR') {
      open(officer ? 'QR Center' : 'My ID')
      return
    }
    setPage(next)
    requestAnimationFrame(() => screen?.scrollTo({ top: page === next ? 0 : (positions[next] ?? 0) }))
  }
  function showFilter(next: string) {
    navigate('Home')
    setFilter(next)
    requestAnimationFrame(() => document.getElementById('preview-screen')?.scrollTo({ top: 0 }))
  }
  function execute(commands: Command[]) {
    const next = structuredClone(book)
    for (const command of commands) {
      post(next, actor.id, command, `PREVIEW-${next.log.length + 1}`, new Date().toISOString())
    }
    setBook(next)
  }
  useEffect(() => {
    if (!toast) {
      return
    }
    const t = setTimeout(() => setToast(''), 2800)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        setQuery('')
        setSheet('Search')
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  const personal = (
    <>
      {link('My ID', IdCard, () => open('My ID'))}
      {link('My attendance', ClipboardCheck, () => open('My attendance'))}
      {link('My payments', Wallet, () => navigate('Finance'), page === 'Finance')}
      {link('Saved', Bookmark, () => showFilter('Saved'), page === 'Home' && filter === 'Saved')}
    </>
  )
  const management = canManage && (
    <>
      <h3>Management</h3>
      {link(
        'Management Center',
        LayoutGrid,
        () => navigate('Management Center'),
        page === 'Management Center',
      )}
      {officer && link('Scan attendance', ScanLine, () => open('Scan attendance'))}
      {admin && link('Members', Users, () => navigate('Members'), page === 'Members')}
      {admin && link(`Approval inbox (${inbox.length})`, Inbox, () => open('Approval inbox'))}
    </>
  )
  const profileCard = (
    <button type="button" className="profile row" onClick={() => open('My profile')}>
      {avatarIcon}
      <span>
        <b>{name}</b>
        <small>{role === 'Student' ? actor.section : role}</small>
      </span>
      <ChevronRight size={18} />
    </button>
  )
  const upcoming = events.map((e, i) => (
    <button type="button" key={e.title} className="event row" onClick={() => viewEvent(i)}>
      <EventDate index={i} />
      <span>
        <b>{e.title}</b>
        <small>
          {e.time} · {e.where}
        </small>
      </span>
    </button>
  ))
  const visible = posts.filter(
    (n) =>
      filter === 'All' ||
      (filter === 'Saved' ? saved.includes(n.title) : filter === 'Events' ? n.event >= 0 : n.event < 0),
  )
  const noticesList = (
    <>
      <button type="button" className="event row" onClick={() => viewEvent(0)}>
        <CalendarDays />
        <span>
          <b>IT Week starts January 18</b>
          <small>Have your ID ready for attendance.</small>
        </span>
      </button>
      <button type="button" className="event row" onClick={() => navigate('Finance')}>
        <Wallet />
        <span>
          <b>Semester clearance</b>
          <small>Check your financial standing.</small>
        </span>
      </button>
    </>
  )
  return (
    <div className="frame" data-device={device} data-theme={theme}>
      <div className="screen" id="preview-screen">
        <a className="skip" href="#content">
          Skip to content
        </a>
        <header>
          <div className="layout">
            <div className="row brandarea">
              <button type="button" className="brand row" onClick={() => navigate('Home')}>
                <img src="/atenza.svg" alt="" width={38} />
                Atenza
              </button>
              <button type="button" className="search row" aria-label="Search" onClick={() => open('Search')}>
                <Search size={18} />
                <span>Search Atenza</span>
              </button>
            </div>
            <nav aria-label="Main">
              {tabs.map(([item, Icon]) => (
                <button
                  type="button"
                  key={item}
                  title={item}
                  aria-current={page === item ? 'page' : undefined}
                  className={item === 'QR' ? 'qr' : ''}
                  onClick={() => navigate(item)}
                >
                  <span>
                    <Icon />
                  </span>
                  {item}
                </button>
              ))}
            </nav>
            <div className="row tools">
              {officer && (
                <button
                  type="button"
                  className="round"
                  aria-label="Create post"
                  onClick={() => open('Create post')}
                >
                  <Plus />
                </button>
              )}
              <button
                type="button"
                className="round"
                aria-label="Notifications"
                onClick={() => {
                  open('Notifications')
                  setUnread(false)
                }}
              >
                <Bell />
                {unread && <i>2</i>}
              </button>
              <button
                type="button"
                className="account row"
                aria-label="My profile"
                onClick={() => open('My profile')}
              >
                {avatarIcon}
                <ChevronDown size={15} />
              </button>
            </div>
          </div>
        </header>
        <div className="layout workspace">
          <aside className="left">
            {profileCard}
            <div className="rule" />
            <h3>My shortcuts</h3>
            {personal}
            {management}
            <div className="rule" />
            <h3>My organization</h3>
            <button type="button" className="profile row" onClick={() => open('DIGITS')}>
              {orgIcon}
              <span>
                <b>DIGITS</b>
                <small>LNU · BSIT</small>
              </span>
            </button>
            {link(
              'Announcements',
              Megaphone,
              () => showFilter('Announcements'),
              page === 'Home' && filter === 'Announcements',
            )}
            {link('Event calendar', CalendarDays, () => navigate('Events'), page === 'Events')}
          </aside>
          <main id="content" tabIndex={-1} className="stack">
            <div className="line heading">
              <h1>{page === 'Home' ? 'Campus feed' : page}</h1>
              <button type="button" className="preview row" onClick={() => open('Preview controls')}>
                <Settings2 size={16} />
                Preview<span> · {role}</span>
                <ChevronDown size={14} />
              </button>
            </div>
            {page === 'Home' && (
              <>
                <div className="filters">
                  {filters.map((label) => (
                    <button
                      type="button"
                      key={label}
                      aria-pressed={label === filter}
                      onClick={() => showFilter(label)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!visible.length && (
                  <section className="panel pad stack">
                    <h2>No saved posts yet</h2>
                    <p>Use the bookmark on a post to find it here.</p>
                    <button type="button" className="soft" onClick={() => showFilter('All')}>
                      Browse posts
                    </button>
                  </section>
                )}
                {visible.map((n) => {
                  const pinned = n.event === 0,
                    liked = likes.includes(n.title),
                    bookmarked = saved.includes(n.title)
                  return (
                    <article key={n.title} className="panel post">
                      <div className="byline line">
                        <button type="button" className="row" onClick={() => open('DIGITS')}>
                          {orgIcon}
                          <span>
                            <b>
                              DIGITS Official <BadgeCheck size={17} />
                            </b>
                            <small>
                              {n.when} · {n.event >= 0 ? 'Event' : 'Announcement'}
                            </small>
                          </span>
                        </button>
                        <div className="row">
                          {pinned && (
                            <span className="pin">
                              <Pin size={14} />
                              Pinned
                            </span>
                          )}
                          <button
                            type="button"
                            className="round save"
                            aria-label={`Save ${n.title}`}
                            aria-pressed={bookmarked}
                            onClick={() => {
                              setSaved(toggle(saved, n.title))
                              setToast(bookmarked ? 'Removed from saved posts' : 'Post saved')
                            }}
                          >
                            <Bookmark fill={bookmarked ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                      </div>
                      <div className="copy">
                        <h2>{n.title}</h2>
                        <p>{n.text}</p>
                      </div>
                      {pinned && (
                        <button
                          type="button"
                          className="art"
                          aria-label="Expand IT Week poster"
                          onClick={() => open('IT Week poster')}
                        >
                          <Poster />
                        </button>
                      )}
                      {n.event >= 0 && (
                        <div className="eventbar line">
                          <div>
                            <b>
                              <CalendarDays />
                              {events[n.event].date}, 2027
                            </b>
                            <small>
                              <MapPin />
                              {events[n.event].where}
                            </small>
                          </div>
                          <button type="button" className="primary" onClick={() => viewEvent(n.event)}>
                            View event
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      )}
                      <div className="postActions line">
                        <button
                          type="button"
                          aria-pressed={liked}
                          className="row"
                          onClick={() => setLikes(toggle(likes, n.title))}
                        >
                          <Heart size={19} fill={liked ? 'currentColor' : 'none'} />
                          {n.likes + Number(liked)} likes
                        </button>
                        {n.event >= 0 ? (
                          <button type="button" className="row" onClick={() => open('My ID')}>
                            <QrCode size={19} />
                            Show QR
                          </button>
                        ) : (
                          <button type="button" onClick={() => navigate('Finance')}>
                            Check clearance
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </>
            )}
            {page === 'Events' && (
              <>
                <section className="panel pad">
                  <h2>Upcoming events</h2>
                  {upcoming}
                </section>
                <section className="panel pad">
                  {link('My attendance', ClipboardCheck, () => open('My attendance'))}
                </section>
              </>
            )}
            {page === 'Finance' && <Payments key={actor.id} actor={actor} book={book} execute={execute} />}
            {page === 'Menu' && (
              <section className="panel pad">
                {profileCard}
                <div className="tiles">{personal}</div>
                {management}
                <h3>Account</h3>
                {link('DIGITS', GraduationCap, () => open('DIGITS'))}
                {link('Notifications', Bell, () => open('Notifications'))}
                {link('Appearance & preview', Settings2, () => open('Preview controls'))}
              </section>
            )}
            {page === 'Management Center' && (
              <section className="panel pad">
                <h2>{role}</h2>
                {role === 'Super Administrator' ? (
                  link('Organization overview', GraduationCap, () => open('DIGITS'))
                ) : (
                  <>
                    {officer &&
                      link(rep ? 'Propose announcement' : 'Create post', Plus, () => open('Create post'))}
                    {management}
                    {link('Finance', Wallet, () => navigate('Finance'))}
                  </>
                )}
              </section>
            )}
            {page === 'Members' && admin && (
              <section className="panel pad stack">
                <label>
                  Section
                  <select
                    value={section}
                    onChange={(e) => {
                      setSection(e.target.value)
                      setChosen([])
                    }}
                  >
                    {['All', 'BSIT 2A', 'BSIT 2B', 'BSIT 3A'].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {members.map((u) => (
                  <div className="row" key={u.id}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${u.name}`}
                      checked={chosen.includes(u.id)}
                      onChange={() => setChosen(toggle(chosen, u.id))}
                    />
                    <button
                      type="button"
                      className="line"
                      onClick={() => {
                        setMember(u.id)
                        open('Member details')
                      }}
                    >
                      {u.name}
                      <small>{u.section}</small>
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="primary"
                  disabled={!chosen.length}
                  onClick={() => open('Review enrollment')}
                >
                  Preview enrollment ({chosen.length})
                </button>
              </section>
            )}
          </main>
          <aside className="right stack">
            <section className="panel pad">
              <div className="line">
                <h2>Upcoming events</h2>
                <button type="button" className="text" onClick={() => navigate('Events')}>
                  See all
                </button>
              </div>
              {upcoming}
            </section>
            <section className="panel pad">
              <h2>Reminders</h2>
              {noticesList}
            </section>
            <small>DIGITS · AY 2026–2027</small>
          </aside>
        </div>
        {sheet && (
          <Sheet key={sheet} title={sheet} close={close}>
            {sheet === 'Preview controls' && (
              <>
                <p>Sample data only. Switch roles to continue a workflow. Reload to reset.</p>
                <label>
                  Preview as
                  <select
                    value={role}
                    onChange={(e) => {
                      setRole(e.target.value)
                      setUnread(true)
                      setChosen([])
                      setFilter('All')
                      navigate('Home')
                    }}
                  >
                    {roles.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <h3>Appearance</h3>
                <div className="options">
                  {appearances.map(([t, Icon]) => (
                    <button
                      type="button"
                      aria-pressed={theme === t}
                      key={t}
                      onClick={() => {
                        setTheme(t)
                        localStorage.setItem('atenza-preview-theme', t)
                      }}
                    >
                      <Icon />
                      {t}
                    </button>
                  ))}
                </div>
                <h3>Viewport</h3>
                <div className="options">
                  {devices.map(([d, Icon]) => (
                    <button type="button" key={d} aria-pressed={device === d} onClick={() => setDevice(d)}>
                      <Icon />
                      {d}
                    </button>
                  ))}
                </div>
                <button type="button" className="primary" onClick={close}>
                  Done
                </button>
              </>
            )}
            {sheet === 'My ID' && <DigitalID name={name} id={actor.id} />}
            {sheet === 'QR Center' && (
              <>
                {link('My ID', IdCard, () => open('My ID'))}
                {link('Scan attendance', ScanLine, () => open('Scan attendance'))}
                {(rep || ['Treasurer', 'Auditor', 'Secretary'].includes(role)) &&
                  link(role === 'Secretary' ? 'Clearance desk' : 'Collections', Wallet, () =>
                    navigate('Finance'),
                  )}
              </>
            )}
            {sheet === 'Scan attendance' && <Scanner />}
            {sheet === 'Notifications' && noticesList}
            {sheet === 'My profile' && (
              <>
                <div className="profile row">
                  {avatarIcon}
                  <span>
                    <b>{name}</b>
                    <small>
                      {role} · {actor.id}
                    </small>
                  </span>
                </div>
                {personal}
                {link('Appearance & preview', Settings2, () => open('Preview controls'))}
              </>
            )}
            {sheet === 'DIGITS' && (
              <>
                <div className="profile row">
                  {orgIcon}
                  <strong>Developmental Integrated Group of Information Technology Students</strong>
                </div>
                <p>LNU · AY 2026–2027</p>
                {link('Announcements', Megaphone, () => showFilter('Announcements'))}
                {link('Upcoming events', CalendarDays, () => navigate('Events'))}
              </>
            )}
            {sheet === 'My attendance' && (
              <>
                <div className="line">
                  General assembly{' '}
                  <span className="row">
                    <Check /> Present
                  </span>
                </div>
                <div className="line">
                  Orientation <span>Absent</span>
                </div>
              </>
            )}
            {sheet === 'IT Week poster' && <Poster />}
            {sheet === 'Event details' && (
              <>
                {selected === 0 && <Poster />}
                <h2>{event.title}</h2>
                <div className="row">
                  <Clock3 />
                  {event.date} · {event.time}
                </div>
                <div className="row">
                  <MapPin />
                  {event.where}
                </div>
                <p>{event.description}</p>
                <button type="button" className="primary" onClick={() => open('My ID')}>
                  <QrCode />
                  Show QR
                </button>
              </>
            )}
            {sheet === 'Member details' && (
              <>
                <h2>{profile.name}</h2>
                <p>
                  {profile.id} · {profile.section}
                </p>
                <p>{profile.roles.join(', ') || 'Member'}</p>
              </>
            )}
            {sheet === 'Review enrollment' && (
              <>
                <p>{chosen.length} selected · Preview only</p>
                {members.map((u) => chosen.includes(u.id) && <p key={u.id}>{u.name}</p>)}
              </>
            )}
            {sheet === 'Search' && (
              <>
                <input
                  type="search"
                  placeholder="Find an event or tool"
                  aria-label="Search Atenza"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {events.map(
                  (e, i) =>
                    search(e.title) && (
                      <button type="button" className="event row" key={e.title} onClick={() => viewEvent(i)}>
                        <EventDate index={i} />
                        {e.title}
                      </button>
                    ),
                )}
                {tabs.map(
                  ([label, Icon]) =>
                    search(label) && <div key={label}>{link(label, Icon, () => navigate(label))}</div>,
                )}
                {search('My ID') && link('My ID', IdCard, () => open('My ID'))}
                {search('My profile') && link('My profile', CircleUserRound, () => open('My profile'))}
              </>
            )}
            {sheet === 'Create post' && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  const title = String(form.get('title')).trim(),
                    text = String(form.get('text')).trim()
                  if (!title || !text || [...posts, ...inbox].some((n) => n.title === title)) {
                    setToast('Enter a new title and a message.')
                    return
                  }
                  const entry = { title, text, event: -1, likes: 0, when: 'Just now' }
                  if (rep) {
                    setInbox([...inbox, entry])
                  } else {
                    setPosts([posts[0], entry, ...posts.slice(1)])
                  }
                  showFilter('All')
                  setToast(rep ? 'Submitted for approval' : 'Announcement published')
                }}
              >
                <label>
                  Announcement title
                  <input required name="title" maxLength={80} />
                </label>
                <label>
                  Message
                  <textarea required name="text" rows={4} />
                </label>
                <p>Audience: DIGITS members</p>
                <button className="primary" type="submit">
                  {rep ? 'Submit for approval' : 'Publish'}
                </button>
                {toast && <small>{toast}</small>}
              </form>
            )}
            {sheet === 'Approval inbox' && (
              <>
                {!inbox.length && <p>No posts awaiting review.</p>}
                {inbox.map((n) => (
                  <article key={n.title} className="stack">
                    <h3>{n.title}</h3>
                    <p>{n.text}</p>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        setPosts([posts[0], n, ...posts.slice(1)])
                        setInbox(inbox.filter((x) => x !== n))
                        showFilter('All')
                      }}
                    >
                      Approve and publish
                    </button>
                  </article>
                ))}
              </>
            )}
          </Sheet>
        )}
        <div className="toast" role="status">
          {toast}
        </div>
      </div>
    </div>
  )
}
