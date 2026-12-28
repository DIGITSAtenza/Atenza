import { supabase } from '../../lib/supabase'
import type { Format, Kind, Report, Request, Scope } from './types'

export interface SavedReport {
  id: number
  filename: string
  event_id: string | null
  created_at: string
  report_kind: Kind | 'event' | null
  report_format: Format | null
  record_count: number | null
}

export function recentReports(org: number, before?: number) {
  const query = supabase.from('report_exports')
    .select('id,filename,event_id,created_at,report_kind,report_format,record_count')
    .eq('org_id', org).order('id', { ascending: false }).limit(10)
  return before ? query.lt('id', before) : query
}

export function regenerate(item: SavedReport): Request | null {
  const { report_kind: kind, report_format: format, event_id: eventId } = item
  if (!kind || !format || (!eventId && (kind === 'event' || kind === 'summary'))) { return null }
  return { kind: kind === 'event' ? 'attendance' : kind, format, eventId: eventId ?? undefined }
}

export async function recordExport(scope: Scope, request: Request, report: Report, bytes: number, signal: AbortSignal) {
  const { error } = await supabase.rpc('record_attendance_export', {
    p_org: scope.org, p_actor: scope.actor, p_event: request.eventId ?? null,
    p_kind: request.kind, p_format: request.format, p_filename: report.filename,
    p_count: report.rows.length, p_bytes: bytes,
  }).abortSignal(signal)
  if (error) { throw new Error(error.message) }
}

export async function legacyFile(org: number, id: number, signal: AbortSignal) {
  const { data, error } = await supabase.from('report_exports').select('content,mime_type')
    .eq('org_id', org).eq('id', id).abortSignal(signal).single<{content: string; mime_type: string}>()
  if (error || !data?.content) { throw new Error('Stored report unavailable.') }
  const raw = data.content
  const bytes = raw.startsWith(String.raw`\x`)
    ? Uint8Array.from(raw.slice(2).match(/../g) ?? [], pair => Number.parseInt(pair, 16))
    : Uint8Array.from(atob(raw), char => char.charCodeAt(0))
  return new Blob([bytes], { type: data.mime_type })
}
