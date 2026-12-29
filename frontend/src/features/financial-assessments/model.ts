import { sumCentavos } from '../../lib/finance'

export type Period = {
  id: string
  term: 'first' | 'second' | 'summer'
  year_start: number
  starts: string
  ends: string
  regular: boolean
  opened: boolean
  enrolled: boolean
}
export type Charge = {
  id: string
  period_id: string
  title: string
  cents: number
  deadline: string | null
  kind: 'membership' | 'required' | 'voluntary'
  effective_on: string
}
export type Campaign = Charge & {
  state: 'pending' | 'approved' | 'declined' | 'cancelled'
  audience: 'participants' | 'everyone'
  issued: number
}
export type Summary = {
  periods: Period[]
  campaigns: Campaign[]
  mine: Charge[]
  events: { id: string; title: string; date: string }[]
  finance: boolean
  organizer: boolean
  today: string
}
export type Action = 'open' | 'propose' | 'approve' | 'decline' | 'sync'
const terms = { first: 'First semester', second: 'Second semester', summer: 'Summer' }
const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
export const money = (cents: number) => currency.format(cents / 100)
export const label = (p: Period) => `${terms[p.term]} · ${p.year_start}–${p.year_start + 1}`
export const date = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-PH', { dateStyle: 'medium' })
export const total = (entries: Charge[]) => sumCentavos(entries.map((c) => (c.kind === 'voluntary' ? 0 : c.cents)))
