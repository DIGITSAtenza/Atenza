import { describe, expect, it } from 'vitest'
import {
  buildDailySeries,
  classifyAnalyticsError,
  formatSessionLabel,
  predictDailyScans,
  sortSessionRows,
  summarizeAttendanceAnalytics,
} from './metrics'

describe('analytics metrics', () => {
  it('pads a 14-day Manila calendar window ending on today', () => {
    const series = buildDailySeries(
      [
        { d: '2026-08-07', cnt: 5 },
        { d: '2026-08-20', cnt: 12 },
      ],
      '2026-08-20',
    )
    expect(series).toHaveLength(14)
    expect(series[0]).toEqual({ d: '2026-08-07', cnt: 5 })
    expect(series[13]).toEqual({ d: '2026-08-20', cnt: 12 })
    expect(series[6]).toEqual({ d: '2026-08-13', cnt: 0 })
  })

  it('forecasts 3 days only when at least 3 days have scans and clamps to zero', () => {
    const sparse = buildDailySeries(
      [
        { d: '2026-08-19', cnt: 4 },
        { d: '2026-08-20', cnt: 8 },
      ],
      '2026-08-20',
    )
    expect(predictDailyScans(sparse)).toBeNull()

    const rising = buildDailySeries(
      [
        { d: '2026-08-18', cnt: 10 },
        { d: '2026-08-19', cnt: 20 },
        { d: '2026-08-20', cnt: 30 },
      ],
      '2026-08-20',
    )
    const pred = predictDailyScans(rising)
    expect(pred).not.toBeNull()
    expect(pred?.trend).toBe('increasing')
    expect(pred?.next_3).toHaveLength(3)
    expect(pred?.next_3.every((v) => v >= 0)).toBe(true)
  })

  it('formats and sorts session rows and summarizes analytics cleanly', () => {
    expect(formatSessionLabel('am_in')).toBe('AM Time In')
    expect(formatSessionLabel('pm_out')).toBe('PM Time Out')
    expect(formatSessionLabel('custom_slot')).toBe('custom slot')

    const sorted = sortSessionRows([
      { session_type: 'pm_out', cnt: 2, present: 2, late: 0 },
      { session_type: 'am_in', cnt: 5, present: 4, late: 1 },
      { session_type: 'pm_in', cnt: 3, present: 2, late: 1 },
    ])
    expect(sorted.map((s) => s.session_type)).toEqual(['am_in', 'pm_in', 'pm_out'])

    const summary = summarizeAttendanceAnalytics(
      {
        events: [
          { event_id: 'E1', event_name: 'One', event_date: '2026-08-18', scans: 0, present: 0, late: 0 },
          { event_id: 'E2', event_name: 'Two', event_date: '2026-08-20', scans: 6, present: 4, late: 2 },
        ],
        sections: [{ section: 'BSIT 2A', cnt: 6, present: 4 }],
        daily: [{ d: '2026-08-20', cnt: 6 }],
        sessions: sorted,
        personal: null,
        is_officer: true,
      },
      [
        { has_am_session: 1, has_pm_session: 1 },
        { has_am_session: 1, has_pm_session: 0 },
      ],
      '2026-08-20',
    )
    expect(summary.totalScans).toBe(6)
    expect(summary.totalPresent).toBe(4)
    expect(summary.totalLate).toBe(2)
    expect(summary.multiSessionCount).toBe(1)
    expect(summary.activeEventCount).toBe(2)
    expect(summary.recentEvents.map((e) => e.event_id)).toEqual(['E2'])
  })

  it('classifies representative, membership, network, and generic errors safely', () => {
    expect(classifyAnalyticsError('Representatives only have scanner access').kind).toBe('representative')
    expect(classifyAnalyticsError('Active organization membership required').kind).toBe('inactive')
    expect(classifyAnalyticsError('Failed to fetch').kind).toBe('network')
    expect(classifyAnalyticsError('internal pg detail').kind).toBe('unknown')
  })
})
