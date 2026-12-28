import type { Scope } from './types'

export interface Identity {
  id:string; label:string; verified:boolean; locked:boolean; closed:boolean
  transition?:{next?:string; label:string; confirmed:boolean}
}

const prefix = 'atenza:station:'
function legacyKey(scope:Scope) {
  return prefix + [scope.org,scope.event,scope.actor].join(':')
}
export function stationKey(scope:Scope, account:string) {
  return prefix + JSON.stringify([import.meta.env.VITE_SUPABASE_URL,account,scope.org,scope.event,scope.actor])
}

export function fresh(label:string):Identity {
  return {id:crypto.randomUUID(),label,locked:false,closed:false,verified:false}
}

export function restore(scope:Scope, account:string, names:string[]):Identity {
  try {
    const raw = sessionStorage.getItem(stationKey(scope,account))
    if (raw) {
      const value:unknown = JSON.parse(raw)
      if (isIdentity(value)) { return value }
    }
    const key = legacyKey(scope)
    const id = sessionStorage.getItem(key)
    const label = sessionStorage.getItem(key+':name')
    if (id && label) { return {...fresh(label),id} }
  } catch { /* Online registration still works without storage. */ }
  return fresh(names[0] ?? '')
}

function isIdentity(value:unknown):value is Identity {
  if (!value || typeof value!=='object') { return false }
  if ('transition' in value) {
    const t = value.transition
    if (!t || typeof t!=='object' || !('label' in t) || typeof t.label!=='string' ||
      !('confirmed' in t) || typeof t.confirmed!=='boolean' || ('next' in t && typeof t.next!=='string')) { return false }
  }
  return 'id' in value && 'label' in value && 'closed' in value && 'locked' in value && 'verified' in value &&
    typeof value.id === 'string' && typeof value.label === 'string' && value.label.length>0 &&
    typeof value.closed === 'boolean' && typeof value.locked === 'boolean' && typeof value.verified === 'boolean'
}

export function persist(scope:Scope,account:string,value:Identity) {
  try {
    sessionStorage.setItem(stationKey(scope,account),JSON.stringify(value))
    sessionStorage.removeItem(legacyKey(scope))
    sessionStorage.removeItem(legacyKey(scope)+':name')
  } catch { /* Keep the live identity in memory. */ }
}

export function clearStations() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) { sessionStorage.removeItem(key) }
    }
  } catch { /* Storage unavailable. */ }
}

export function offlineAllowed(value:Identity) {
  return value.verified && !value.locked && !value.closed && !value.transition && !!value.id && !!value.label
}
