// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useOrganizations } from './administration'

const {read,send}=vi.hoisted(()=>({read:vi.fn(),send:vi.fn()}))
vi.mock('../../lib/api',()=>({apiRequest:send}))
vi.mock('../../lib/supabase',()=>({supabase:{rpc:()=>({single:read})}}))

let root:ReturnType<typeof createRoot>
let model:ReturnType<typeof useOrganizations>
function Host({id}:{id:number}) {
  const result=useOrganizations(id)
  useLayoutEffect(()=>{model=result})
  return null
}
beforeEach(()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  root=createRoot(document.createElement('div'))
  read.mockResolvedValue({data:[{id:2}]})
})
afterEach(async()=>{
  await act(async()=>root.unmount())
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('ignores a delayed organization response after navigation',async()=>{
  let finish!:()=>void
  read.mockReturnValueOnce(new Promise(resolve=>{finish=()=>resolve({data:[{id:1}]})}))
  await act(async()=>root.render(<Host id={1}/>))
  await act(async()=>root.render(<Host id={2}/>))
  await act(async()=>finish())
  expect(model.orgs).toEqual([{id:2}])
})

it('rejects double submission and reuses a request on retry without storing credentials',async()=>{
  await act(async()=>root.render(<Host id={2}/>))
  const done=vi.fn()
  const submit=()=>model.provision({first_name:'Ada',last_name:'Lovelace',middle_initial:''},'temporary',done)
  send.mockRejectedValueOnce(new Error('Timeout'))
  await act(async()=>{await Promise.all([submit(),submit()])})
  expect(done).not.toHaveBeenCalled()
  expect(send).toHaveBeenCalledTimes(1)
  send.mockResolvedValueOnce({student_id:'ADMIN003',email:'admin003@example.org'})
  await act(async()=>submit())
  expect(send.mock.calls[0][1]).toEqual(send.mock.calls[1][1])
  expect(done).toHaveBeenCalledOnce()
  expect(JSON.stringify([sessionStorage,localStorage])).not.toContain('temporary')
})
