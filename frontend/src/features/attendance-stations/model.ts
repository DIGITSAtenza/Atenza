import type { Station } from './types'

export function stationNames(text:string) {
  const names = text.split(/\r?\n/).map(n=>n.trim())
  if (names.length>50 || names.some(n=>!n || Array.from(n).length>60)) {
    throw new Error('Use 1–50 names, one per line, with 1–60 characters each. Remove blank lines.')
  }
  if (new Set(names.map(n=>n.toLowerCase())).size !== names.length) {
    throw new Error('Each station name must be unique.')
  }
  return names
}

export function overview(rows:Station[]) {
  const open = rows.filter(s=>s.state!=='Closed')
  const connected = open.filter(s=>s.state==='Connected').length
  return {
    connected, stale:open.length-connected, closed:rows.length-open.length,
    locked:new Set(open.values().filter(s=>s.locked).map(s=>s.operatorId)).size,
    pending:open.reduce((sum,s)=>sum+(s.pending ?? 0),0),
    unknown:open.filter(s=>s.pending===null).length,
  }
}

export function priority(row:Station) {
  if (row.state==='Closed') { return 4 }
  if (row.locked) { return 0 }
  if (row.state!=='Connected') { return 1 }
  return row.pending === 0 ? 3 : 2
}
