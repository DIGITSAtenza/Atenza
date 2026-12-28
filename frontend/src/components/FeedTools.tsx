import { createContext, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import Modal from './Modal'
import { studentEvents } from '../lib/studentEvents'
import { supabase } from '../lib/supabase'
import type { UserProfile } from '../lib/types'
import '../styles/live-feed.css'

export const FeedContext = createContext<{orgName:string; digits:boolean; rightRail:HTMLElement|null}>({ orgName: 'Campus', digits:false, rightRail:null })

export function CampusSearch({profile,close}:{profile:UserProfile;close:()=>void}) {
  const [query,setQuery] = useState('')
  const [rows,setRows] = useState<{ title:string; to:string; kind:string }[]>([])
  const [state,setState] = useState('Loading results…')
  useEffect(() => {
    let active = true
    void Promise.all([studentEvents(profile),supabase.from('announcements').select('title,id').eq('org_id',profile.org_id)
      .order('created_at',{ascending:false}).limit(50)]).then(([events,posts])=>{
      if (!active) { return }
      setState(events.error || posts.error ? 'Some results are unavailable. Reopen search to retry.' : '')
      setRows([
        ...(events.data ?? []).map(e=>({title:e.event_name,to:`/events/${encodeURIComponent(e.event_id)}`,kind:'Event'})),
        ...(posts.data ?? []).map(p=>({title:String(p.title),to:`/?post=${p.id}`,kind:'Announcement'})),
      ])
    })
    return ()=>{active=false}
  },[profile])
  const results = rows.filter(r=>r.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0,15)
  return <Modal titleId="search-title" dismiss={close}>
    <div className="modal-content feed-results">
      <div className="task-heading"><h2 id="search-title">Search Atenza</h2><button type="button" className="campus-round" aria-label="Close search" onClick={close}><X /></button></div>
      <input autoFocus type="search" aria-label="Search events and announcements" placeholder="Events and announcements" value={query} onChange={e=>setQuery(e.target.value)} />
      {state && <p role="status">{state}</p>}
      {!state && !results.length && <p role="status">No matching events or announcements.</p>}
      {results.map(r=><Link key={r.to} to={r.to} onClick={close}>{r.title}<small>{r.kind}</small></Link>)}
    </div>
  </Modal>
}
