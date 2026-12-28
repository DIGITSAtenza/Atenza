// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { ReviewProvider } from './ReviewProvider'
import { CaseAction } from './CaseAction'
import { ReviewInbox } from './Reviews'
import { createReviewStore } from './store'
import { encodeFiles, validateFiles } from './evidence'
import { classify } from './errors'
import type { Draft } from './types'

const { auth, rpc, invalidate, answer } = vi.hoisted(() => ({
  answer: vi.fn(),
  auth: {profile:{id:7,org_id:1},user:{id:'one'}}, rpc:vi.fn<(name:string, args:{p_action:string}) => {abortSignal:() => {single: () => Promise<object>}}>(), invalidate:vi.fn(),
}))
vi.mock('../../context/AuthContext', () => ({useAuth:() => auth}))
vi.mock('../../lib/supabase', () => ({supabase:{rpc}}))
vi.mock('../../lib/studentEvents', () => ({invalidateStudentEvents:invalidate}))
let root:Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  auth.profile.org_id = 1
  auth.user.id = 'one'
  answer.mockReset()
  vi.clearAllMocks()
  rpc.mockReturnValue({abortSignal:() => ({single:answer})})
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

const draft = ():Draft => ({note:'Please check',mark:'Late',files:[]})
const correction = {event:'EVT',action:'correction',remaining:3} as const
const ok = {data:{id:'ok'},error:null,status:200}
async function render(inbox=false) {
  await act(async () => root.render(<MemoryRouter>
    <ReviewProvider actor={7} org={auth.profile.org_id} identity={auth.user.id}>
      {inbox ? <ReviewInbox /> : <CaseAction {...correction} />}
    </ReviewProvider>
  </MemoryRouter>))
}
async function click(text:string) {
  const button = [...document.querySelectorAll('button')].find(b => b.textContent === text)
  if (!button) { throw new Error('Missing button: ' + text) }
  await act(async () => button.click())
}
function note() {
  const field = document.querySelector('textarea')
  if (!field) { throw new Error('Missing reason') }
  return field
}
async function enter() {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set?.call(note(),'New evidence')
    note().dispatchEvent(new Event('input',{bubbles:true}))
    const select = document.querySelector('select')
    if (select) {
      select.value = 'Present'
      select.dispatchEvent(new Event('change',{bubbles:true}))
    }
  })
}

it('restores dismissed drafts and clears them on discard or identity changes',async () => {
  await render()
  await click('Request correction')
  await enter()
  await click('Close')
  await click('Request correction')
  expect(note().value).toBe('New evidence')
  expect(document.querySelector('select')?.value).toBe('Present')
  await click('Discard draft')
  await click('Request correction')
  expect(note().value).toBe('')
  await enter()
  auth.profile.org_id = 2
  await render()
  await click('Request correction')
  expect(note().value).toBe('')
  await enter()
  auth.user.id = 'two'
  await render()
  expect(document.querySelector('textarea')).toBeNull()
})

it('shows errors, retries, and distinguishes an empty inbox',async () => {
  answer.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({...ok,data:[]})
  await render(true)
  expect(document.body.textContent).toContain('Could not load')
  await click('Retry')
  expect(document.body.textContent).toContain('No pending')
})

it('checks size, type, quantity and file signatures before submission',async () => {
  const file = new File(['%PDF-test'],'proof.pdf',{type:'application/pdf'})
  expect(() => validateFiles([file,file],1)).toThrow(/up to 1/)
  expect(() => validateFiles([new File(['a'],'bad.exe')],1)).toThrow(/bad.exe/)
  expect(() => validateFiles([new File([new Uint8Array(5_242_881)],'large.png',{type:'image/png'})],1)).toThrow(/large.png/)
  const signal = new AbortController().signal
  await expect(encodeFiles([new File(['xxxxx'],'fake.png',{type:'image/png'})],1,signal)).rejects.toThrow(/fake.png/)
  expect((await encodeFiles([file],1,signal))[0].mime).toBe('application/pdf')
})

it('deduplicates reads and submissions and refreshes summaries only on approval',async () => {
  const store = createReviewStore(1,7,'one')
  answer.mockResolvedValue(ok)
  const read = store.read('')
  expect(store.read('')).toBe(read)
  await read
  const target = {action:'approve',event:'EVT',version:1,id:'case'} as const
  const saved = store.save('first',target,draft())
  await expect(store.save('second',target,draft())).rejects.toThrow(/in progress/)
  await saved
  expect(rpc).toHaveBeenCalledTimes(2)
  expect(store.revision('')).toBe(1)
  expect(store.revision('EVT')).toBe(1)
  expect(store.revision('summary:EVT')).toBe(1)
  expect(invalidate).toHaveBeenCalledOnce()
})

it('checks a receipt before resubmitting after network loss',async () => {
  const store = createReviewStore(1,7,'one')
  const values = draft()
  store.drafts.set('key',values)
  answer.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({...ok,data:{saved:true}})
  await expect(store.save('key',correction,values)).rejects.toThrow(/verify submission/)
  expect(store.drafts.get('key')).toBe(values)
  await store.save('key',correction,values)
  expect(rpc.mock.calls.map(([,args]: [string, {p_action:string}]) => args.p_action)).toEqual(['correction','status','status'])
  expect(store.drafts.size).toBe(0)
})

it('aborts queued submissions and drops private state when the provider stops',async () => {
  const store = createReviewStore(1,7,'one')
  const stop = store.start()
  store.drafts.set('key',draft())
  const pending = store.save('key',correction,draft())
  stop()
  await expect(pending).rejects.toThrow()
  expect(store.signal.aborted).toBe(true)
  expect(store.drafts.size).toBe(0)
  expect(rpc).not.toHaveBeenCalled()
})

it('classifies duplicate, stale, changed and expired cases without leaking internal messages',() => {
  expect(classify('23505','').duplicate).toBe(true)
  expect(classify('40001','').refresh).toBe(true)
  expect(classify('','Attendance changed').message).toMatch(/Compare/)
  expect(classify('','Appeal expired').message).toMatch(/deadline/)
  expect(classify('','secret database details').message).not.toMatch(/secret/)
})
