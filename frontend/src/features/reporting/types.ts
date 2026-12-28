export type Kind = 'attendance' | 'summary' | 'analytics'
export type Format = 'csv' | 'pdf'
export interface Request {
  kind: Kind
  format: Format
  eventId?: string
}
export interface Scope { org: number; actor: number }
export interface Page {
  until: number | null
  expected: number | null
  organization: string
  event: string | null
  logo: string | null
  rows: { id: number; cells: (string | number | null)[] }[]
}
export interface Report extends Pick<Page, 'organization' | 'event' | 'logo'> {
  title: string
  filename: string
  headers: string[]
  rows: string[][]
  generated: string
}
