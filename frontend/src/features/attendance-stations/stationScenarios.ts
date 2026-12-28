import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'
import type { Dashboard } from './types'

export async function verifyStations(db:PGlite,admin:string,officer:string,student:string) {
  const login = (uid:string) => db.exec(`reset role; set role authenticated; set test.uid='${uid}'`)
  async function call<T=unknown>(action:string,data:object={},org=1) {
    return (await db.query<{v:T}>("select public.station_control($1,'EVT-CLEAN',$2,$3::jsonb) v",
      [org,action,JSON.stringify(data)])).rows[0].v
  }
  const id = crypto.randomUUID()
  const next = crypto.randomUUID()
  const pulse = {id,label:'Main',session:'am_in',pending:2}
  const lock = {id,note:'Device missing'}
  await login(student)
  await expect(call('pulse',pulse)).rejects.toThrow()
  await login(admin)
  await expect(call('dashboard',{},2)).rejects.toThrow()
  for (const names of [['A',' a '],[''],[]]) {
    await expect(call('configure',{names})).rejects.toThrow()
  }
  await call('configure',{names:['Main','Side']})
  await login(officer)
  await expect(call('configure',{names:['Other']})).rejects.toThrow()
  await call('pulse',pulse)
  await call('pulse',pulse)
  await call('pulse',{...pulse,id:crypto.randomUUID()})
  await expect(call('close',{id})).rejects.toThrow()
  await expect(call('close',pulse)).rejects.toThrow()
  await login(admin)
  await expect(call('configure',{names:['Side']})).rejects.toThrow()
  await expect(call('lock',{id})).rejects.toThrow()
  await call('lock',lock)
  await login(officer)
  expect(await call('pulse',{...pulse,id:crypto.randomUUID()})).toMatchObject({locked:true})
  await expect(call('close',{id,pending:0})).rejects.toThrow()
  await call('incident',{...lock,kind:'Lost device',missing:2})
  await login(admin)
  const report = await call<Dashboard>('dashboard')
  expect(report.stations.map(s=>s.locked)).toEqual([true,true,true])
  expect(report.history.filter(a=>a.action==='station_register')).toHaveLength(3)
  const resolve = {incident:report.incidents[0].id,note:'Found device'}
  await call('unlock',lock)
  await login(officer)
  await expect(call('resolve',resolve)).rejects.toThrow()
  const move = {...pulse,next,label:'Side',confirmed:true}
  await expect(call('switch',{...move,next:id})).rejects.toThrow()
  await call('switch',move)
  await call('switch',move)
  await call('close',{id:next,pending:0})
  await call('close',{id:next,pending:0})
  await login(admin)
  await call('resolve',resolve)
  const finalReport = await call<Dashboard>('dashboard')
  expect(finalReport.incidents).toEqual([])
  expect(finalReport.history.slice(-3).map(a=>a.action)).toEqual(['station_switch','station_close','station_resolve'])
  await db.exec("reset role; delete from atenza_reviews.station_incidents where event_id='EVT-CLEAN'; delete from atenza_reviews.stations where event_id='EVT-CLEAN'; update public.events set station_names=array['Main'] where event_id='EVT-CLEAN'")
}
