import { useEffect, useState } from 'react'
import { useReviews, useReviewRevision } from './ReviewProvider'
import type { List, Group } from './types'

export function useAttendanceReviews(event:string) {
  const store = useReviews()
  const revision = useReviewRevision(event)
  const [result,setResult] = useState<{store:typeof store; event:string; data?:List | Group[]; error?:boolean}>()
  useEffect(() => {
    let active = true
    void store.read(event).then(data => {
      if (active) { setResult({store,event,data}) }
    }).catch(() => {
      if (active) { setResult({store,event,error:true}) }
    })
    return () => { active = false }
  }, [store,event,revision])
  const current = result?.store === store && result.event === event ? result : undefined
  return { data:current?.data, failed:current?.error, retry:() => store.invalidate(event) }
}

export function useReviewInbox() {
  const {data,failed,retry} = useAttendanceReviews('')
  return {groups:Array.isArray(data) ? data : undefined, failed, retry}
}
