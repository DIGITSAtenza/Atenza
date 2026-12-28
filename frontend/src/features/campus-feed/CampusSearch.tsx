import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import Modal from '../../components/Modal'
import type { UserProfile } from '../../lib/types'
import { searchCampusFeed } from './data'

export function CampusSearch({ profile, close }: { profile: UserProfile; close: () => void }) {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<Awaited<ReturnType<typeof searchCampusFeed>>['rows']>([])
  const [state, setState] = useState('Loading results…')

  useEffect(() => {
    let active = true
    void searchCampusFeed(profile).then((result) => {
      if (!active) { return }
      setState(result.error ? 'Some results are unavailable. Reopen search to retry.' : '')
      setRows(result.rows)
    }).catch(() => {
      if (active) { setState('Some results are unavailable. Reopen search to retry.') }
    })
    return () => { active = false }
  }, [profile])

  const results = rows.filter((row) => row.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 15)
  return <Modal titleId="search-title" dismiss={close}>
    <div className="modal-content feed-results">
      <div className="task-heading"><h2 id="search-title">Search Atenza</h2><button type="button" className="campus-round" aria-label="Close search" onClick={close}><X /></button></div>
      <input autoFocus type="search" aria-label="Search events and announcements" placeholder="Events and announcements" value={query} onChange={(event) => setQuery(event.target.value)} />
      {state && <p role="status">{state}</p>}
      {!state && !results.length && <p role="status">No matching events or announcements.</p>}
      {results.map((row) => <Link key={row.to} to={row.to} onClick={close}>{row.title}<small>{row.kind}</small></Link>)}
    </div>
  </Modal>
}
