import { useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import { useSanctions } from '../features/sanctions/useSanctions'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { sanctionReport } from '../lib/sanctionReport'
import { tableWrap } from '../lib/ui'

const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const money = (cents: number) => pesos.format(cents / 100)

export default function SanctionAnalytics({ orgId }: { orgId: number }) {
  const {profile} = useAuth()
  const {data,error,refresh} = useSanctions({org:orgId,actor:profile?.id ?? 0,manage:true})
  const report = useMemo(() => data && sanctionReport(data.rows),[data])
  const total = report ? report.collected + report.outstanding : 0
  const rate = report && total ? report.collected / total * 100 : 0
  return (
    <div className="campus-task analytics-page finance-report">
      <section className="task-heading">
        <div>
          <h1>Sanctions analytics</h1>
          <p className="welcome-sub">Current payment status across all events in your organization.</p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!error && !report}
            onClick={refresh}
          >
            <RefreshCw aria-hidden="true" /> Refresh
          </button>
          <Link className="btn btn-primary" to="/sanctions">Manage sanctions</Link>
        </div>
      </section>
      {error ? <p role="alert" className="flash-message flash-danger">{error}</p>
        : !report ? <p role="status">Loading sanctions…</p>
        : !report.events.length ? <p className="empty-state">No sanctions have been issued yet.</p>
        : (
          <>
            <section className="stats-grid" aria-label="Sanction totals">
              <div className="admin-stat-card"><span className="stat-label">Total assessed</span><strong className="stat-value">{money(report.assessed)}</strong><small>{report.issued} issued</small></div>
              <div className="admin-stat-card"><span className="stat-label">Collected</span><strong className="stat-value">{money(report.collected)}</strong><small>{report.paid} paid</small></div>
              <div className="admin-stat-card"><span className="stat-label">Outstanding</span><strong className="stat-value">{money(report.outstanding)}</strong><small>{report.unpaid} unpaid</small></div>
              <div className="admin-stat-card"><span className="stat-label">Collection rate</span><strong className="stat-value">{total ? `${rate.toFixed(1)}%` : '—'}</strong><progress aria-label="Share of collectible amount collected" value={rate} max={100} /></div>
              <div className="admin-stat-card">Waived <strong>{money(report.waived)}</strong></div>
              <div className="admin-stat-card">Refunded <strong>{money(report.refunded)}</strong></div>
              <div className="admin-stat-card">Pending reconciliation <strong>{money(report.pending)}</strong></div>
            </section>
            <section className="task-paper">
              <div className="section-header"><h2>Collections by event</h2><span className="small muted">Newest events first</span></div>
              <div className={`table-responsive ${tableWrap}`} role="region" aria-label="Sanctions collections by event" tabIndex={0}>
                <table>
                  <thead><tr><th>Event</th><th>Paid / unpaid</th><th>Assessed</th><th>Collected</th><th>Outstanding</th><th>Waived</th><th>Refunded</th><th>Pending</th></tr></thead>
                  <tbody>{report.events.map(event => (
                    <tr key={event.id}>
                      <th scope="row">{event.name}<small>{event.date} · {event.id}</small></th>
                      <td>{event.paid} / {event.unpaid}</td>
                      <td>{money(event.assessed)}</td>
                      <td>{money(event.collected)}</td>
                      <td>{money(event.outstanding)}</td><td>{money(event.waived)}</td><td>{money(event.refunded)}</td><td>{money(event.pending)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
          </>
        )}
    </div>
  )
}
