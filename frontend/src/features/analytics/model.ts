export interface EventAnalyticsRow {
  event_id: string
  event_name: string
  event_date: string
  scans: number
  present: number
  late: number
}

export interface SectionAnalyticsRow {
  section: string
  cnt: number
  present: number
}

export interface DailyScanPoint {
  d: string
  cnt: number
}

export interface SessionAnalyticsRow {
  session_type: string
  cnt: number
  present: number
  late: number
}

export interface PersonalAnalytics {
  total: number
  present: number
}

export interface AnalyticsData {
  events: EventAnalyticsRow[]
  sections: SectionAnalyticsRow[]
  daily: DailyScanPoint[]
  sessions: SessionAnalyticsRow[]
  personal: PersonalAnalytics | null
  is_officer: boolean
}

export interface SessionEventRow {
  has_am_session: number
  has_pm_session: number
}

export type TrendDirection = 'increasing' | 'decreasing' | 'stable'

export interface ScanForecast {
  trend: TrendDirection
  next_3: number[]
}

export type AnalyticsErrorKind = 'representative' | 'inactive' | 'network' | 'unknown'

export interface AnalyticsLoadOutcome {
  ok: true
  data: AnalyticsData
  sessionEvents: SessionEventRow[] | null
  sessionsUnavailable: boolean
}

export interface AnalyticsLoadFailure {
  ok: false
  kind: AnalyticsErrorKind
  message: string
}

export type AnalyticsResult = AnalyticsLoadOutcome | AnalyticsLoadFailure
