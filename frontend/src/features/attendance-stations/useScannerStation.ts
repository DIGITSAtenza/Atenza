import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import type { ScannerIdentity } from '../../lib/scannerIdentity'
import { createStationStore } from './store'

export function useScannerStation(owner:ScannerIdentity,event:string,names:string[]|undefined,
  session:string,pending:number|null,online:boolean,canSend:boolean) {
  const {org_id:org,id:actor,auth_user_id:account} = owner
  const labels = JSON.stringify(names ?? [])
  const store = useMemo(() => createStationStore({org,event,actor},account,JSON.parse(labels) as string[]),
    [org,event,actor,account,labels])
  const state = useSyncExternalStore(store.subscribe,store.get)
  useLayoutEffect(() => store.updatePending(pending),[store,pending])
  useLayoutEffect(() => store.start(canSend,online,session),[store,canSend,online,session])
  const ready = online ? canSend && state.phase==='Connected' : state.phase==='Offline'
  return {state,store,pending,ready,canSend}
}
