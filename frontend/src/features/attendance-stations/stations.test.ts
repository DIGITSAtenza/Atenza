// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { heartbeat } from './heartbeat'
import { stationNames } from './model'
import { createStationStore } from './store'

const {rpc} = vi.hoisted(()=>({rpc:vi.fn()}))
vi.mock('../../lib/supabase',()=>({supabase:{rpc}}))
const names = ['Main','Side']
const scope = {actor:3,org:1,event:'A'}
const make = (account='first') => createStationStore(scope,account,names)
const answer = vi.fn()
const report = (locked=false) => ({data:{names,locked},status:200})
beforeEach(()=>{
  vi.useFakeTimers()
  vi.stubGlobal('BroadcastChannel',undefined)
  sessionStorage.clear()
  rpc.mockReturnValue({abortSignal:()=>({single:answer})})
  answer.mockResolvedValue(report())
})
afterEach(()=>{
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('validates trimmed unique names and limits',()=>{
  expect(stationNames(' Main \nSide ')).toEqual(names)
  for (const text of ['A\na','A\n ','','x'.repeat(61),Array.from({length:51},(_,i)=>String(i)).join('\n')]) {
    expect(()=>stationNames(text)).toThrow()
  }
})

it('permits offline capture only on a previously verified, unlocked account',async()=>{
  const store = make()
  const stop = store.start(true,true,'am_in')
  await vi.advanceTimersByTimeAsync(0)
  expect(store.get().phase).toBe('Connected')
  stop?.()
  const restored = make()
  restored.start(false,false,'am_in')
  expect(restored.get().phase).toBe('Offline')
  expect(restored.get().station.id).toBe(store.get().station.id)
  const other = make('other')
  other.start(false,false,'am_in')
  expect(other.get().phase).toBe('Error')
  answer.mockResolvedValue(report(true))
  const end = restored.start(true,true,'am_in')
  await vi.advanceTimersByTimeAsync(0)
  end?.()
  restored.start(false,false,'am_in')
  expect(restored.get().phase).toBe('Locked')
})

it('requires confirmation for unknown or pending counts and preserves closure',async()=>{
  const store = make()
  const stop = store.start(true,true,'am_in')
  await vi.advanceTimersByTimeAsync(0)
  store.change('Side',false)
  store.updatePending(2)
  store.change(null,false)
  expect(rpc).toHaveBeenCalledTimes(1)
  store.change('Side',true)
  await vi.advanceTimersByTimeAsync(0)
  expect(store.get().station.label).toBe('Side')
  store.change(null,true)
  await vi.advanceTimersByTimeAsync(0)
  stop?.()
  expect(make().get().phase).toBe('Closed')
})

it('coalesces requests, backs off after failure and aborts on teardown',async()=>{
  let finish!:(ok:boolean)=>void
  const task = vi.fn((_signal:AbortSignal)=>new Promise<boolean>(resolve=>{finish=resolve}))
  const clock = heartbeat(task)
  clock.trigger()
  window.dispatchEvent(new Event('online'))
  expect(task).toHaveBeenCalledTimes(1)
  finish(true)
  await vi.advanceTimersByTimeAsync(1)
  expect(task).toHaveBeenCalledTimes(2)
  finish(false)
  await vi.advanceTimersByTimeAsync(29_999)
  expect(task).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(task).toHaveBeenCalledTimes(3)
  clock.stop()
  expect(task.mock.calls[2][0].aborted).toBe(true)
  finish(true)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(task).toHaveBeenCalledTimes(3)
})
