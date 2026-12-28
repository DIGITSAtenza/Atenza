export interface Scope { org:number; event:string; actor:number }
export type Phase = 'Initializing' | 'Connected' | 'Offline' | 'Stale' | 'Locked' | 'Closed' | 'Error'
export interface Station {
  id:string; label:string; operator:string; operatorId:number; session:string
  state:'Connected'|'Closed'|'Delayed'|'Unreachable'; seen:string; locked:boolean; pending:number|null
}
export const incidentTypes = ['Lost device','Damaged device','Connectivity','Synchronization','Other']
export interface Incident {
  id:string; station_id:string|null; reporter:number; kind:string; description:string
  missing:number|null; immediate:string|null; created:string
}
export interface Activity {
  actor:string; action:string; at:string
  details:{station?:string; reason?:string; label?:string; names?:string[]; next?:string; incident?:string}
}
export interface Dashboard {
  at:string; manager:boolean; event:string; names:string[]; stations:Station[]; incidents:Incident[]; history:Activity[]
}
export interface Pulse { locked:boolean; names:string[] }
export type Command = 'dashboard'|'pulse'|'close'|'switch'|'configure'|'lock'|'unlock'|'incident'|'resolve'
