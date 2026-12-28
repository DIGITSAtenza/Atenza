import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import Modal from '../../components/Modal'
import { apiRequest } from '../../lib/api'
import { supabase } from '../../lib/supabase'

export interface Member {
  user_id:number
  is_admin:boolean
  status:string
  users:{student_id:string;first_name:string;last_name:string;section:string;year_level:string;is_active:number}
}
export interface Organization {
  id:number; name:string; slug:string; is_active:boolean; members:number; admins:number; events:number
  people:Member[]
  pending:{login:string;request:string;created:string}[]
  history:{action:string;actor:string;at:string;details:string}[]
}
type Action = 'activate'|'deactivate'|'promote'|'demote'|'remove'|'cancel'|'add'|'create'
interface Change {
  action:Action; org:Organization; subject:string; fields?:object; done?:()=>void
}
const consequences = {
  activate:'Restore access to this organization.',
  deactivate:'Suspend access for all members. Memberships and records will be preserved.',
  promote:'Grant administrator privileges in this organization.',
  demote:'Remove administrator privileges and retain membership.',
  remove:'Remove membership in this organization. The login will remain.',
  cancel:'Prevent this pending login from being created. A new request will be required.',
  add:'Grant the selected membership in this organization.',
  create:'Create an organization.',
}

async function command<T>(org:number|null,action:Action|'read',fields:object={}) {
  const {data,error} = await supabase.rpc('organization_admin',{p_org:org,p_action:action,p_data:fields}).single<T>()
  if (error) { throw new Error(error.message) }
  if (!data) { throw new Error('No response. Refresh before retrying.') }
  return data
}

export function useOrganizations(id:number|null) {
  const [orgs,setOrgs] = useState<Organization[]>([])
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [dialog,ask] = useState<Change>()
  const revision = useRef(0)
  const writing = useRef(false)
  const ticket = useRef<{person:string;request:string}|null>(null)
  const load = useCallback(async () => {
    const version = ++revision.current
    setLoading(true)
    try {
      const rows = await command<Organization[]>(id,'read')
      if (version!==revision.current) { return }
      if (id!==null && !rows.length) { throw new Error('Organization unavailable.') }
      setOrgs(rows)
    } catch (error) {
      if (version===revision.current) {
        setOrgs([])
        setError(error instanceof Error ? error.message : 'Unable to load organizations.')
      }
    } finally {
      if (version===revision.current) { setLoading(false) }
    }
  },[id])
  useLayoutEffect(()=>{
    const controller=new AbortController()
    void Promise.resolve().then(()=>{ if (!controller.signal.aborted) { void load() } })
    return ()=>{
      controller.abort()
      revision.current+=1
    }
  },[load])

  async function run(operation:()=>Promise<string>,done?:()=>void) {
    if (writing.current || loading) { return }
    writing.current=true
    const version=++revision.current
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const message=await operation()
      if (version!==revision.current) { return }
      setNotice(message)
      done?.()
      ask(undefined)
    } catch (error) {
      if (version===revision.current) {
        setError(error instanceof Error ? error.message : 'Check the latest state before retrying.')
        ask(undefined)
      }
    } finally {
      if (version===revision.current) {
        await load()
        writing.current=false
        setBusy(false)
      }
    }
  }
  function confirm(reason:string) {
    if (!dialog) { return }
    const {org,action,fields,done}=dialog
    void run(async()=>{
      await command(org.id,action,{...fields,reason})
      return org.name+' updated.'
    },done)
  }
  function provision(person:{first_name:string;last_name:string;middle_initial:string}, password:string,done:()=>void) {
    const key=JSON.stringify(person)
    if (ticket.current?.person!==key) { ticket.current={person:key,request:crypto.randomUUID()} }
    const request=ticket.current.request
    return run(async()=>{
      const result=await apiRequest<{student_id:string;email:string}>('/api/super-admin/orgs/'+id+'/admins',{
        method:'POST',body:JSON.stringify({...person,password,request}),
      })
      ticket.current=null
      return 'Administrator created. Login '+result.student_id+' · '+result.email
    },done)
  }
  function create(name:string,slug:string,done:()=>void) {
    return run(async()=>{
      await command(null,'create',{name,slug})
      return 'Organization created.'
    },done)
  }
  function toggleActive(org:Organization) {
    ask({org,action:org.is_active?'deactivate':'activate',subject:org.slug})
  }
  function membership(org:Organization,m:Member,action:'promote'|'demote'|'remove') {
    ask({org,action,subject:[m.users.first_name,m.users.last_name,m.users.student_id].join(' '),
      fields:{user:m.user_id,expected:m.is_admin}})
  }
  function cancel(org:Organization,request:string,login:string) {
    ask({org,action:'cancel',subject:login,fields:{request},done:()=>{
      if (ticket.current?.request===request) { ticket.current=null }
    }})
  }
  const disabled=busy||loading
  function dismiss() { if (!disabled) { ask(undefined) } }
  const feedback=<>
    {error && <div className="flash-message flash-danger" role="alert">{error} <button type="button" className="btn btn-sm" disabled={disabled} onClick={()=>{setError('');void load()}}>Refresh</button></div>}
    {notice && <div className="flash-message flash-success" role="status">{notice}</div>}
    {dialog && <Modal titleId="org-confirm" dismiss={dismiss}>
      <form className="modal-content case-list" onSubmit={e=>{
        e.preventDefault()
        confirm(String(new FormData(e.currentTarget).get('reason')??'').trim())
      }}>
        <h2 id="org-confirm">{dialog.action[0].toUpperCase()+dialog.action.slice(1)} · {dialog.org.name}</h2>
        <strong>{dialog.subject}</strong>
        <p>{consequences[dialog.action]}</p>
        {['deactivate','remove','demote','cancel'].includes(dialog.action) &&
          <label>Reason<textarea name="reason" required minLength={3} maxLength={500} /></label>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" disabled={disabled} onClick={dismiss}>Go back</button>
          <button type="submit" className="btn btn-primary" disabled={disabled}>Confirm</button>
        </div>
      </form>
    </Modal>}
  </>
  return {orgs,loading,disabled,feedback,toggleActive,membership,ask,create,provision,cancel}
}
