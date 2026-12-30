import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { isSuperAdmin } from '../../lib/types'
import { supabase } from '../../lib/supabase'
import { downloadBlob } from '../../lib/reports'
import TableViewport from '../../components/TableViewport'
import expected from './coverage.json'

interface Snapshot {
  checked: string
  unexpected: number
  coverage: {
    migration: string
    checksum: string
    requires: string | null
    verified: string
    failures: number
    evidence: string
  }[]
}

function summarize(snapshot: Snapshot) {
  const steps = expected.map(({ migration, checksum, prerequisite }, i) => {
    const record = snapshot.coverage[i]
    const identity =
      record?.migration === migration && record.checksum === checksum && record.requires === prerequisite
    const problem = !identity
      ? 'Verify registry and checksum'
      : record.failures !== 0
        ? 'Review changed or missing schema objects'
        : ''
    return {
      migration,
      prerequisite,
      blocking: !!problem,
      severity: !identity ? 'High' : problem ? 'Critical' : 'Informational',
      status: problem || (record.evidence === 'baseline' ? 'Verified baseline' : 'Verified'),
    }
  })
  const unexpected = snapshot.unexpected + Math.max(0, snapshot.coverage.length - expected.length)
  return {
    checked: snapshot.checked,
    unexpected,
    ready: unexpected === 0 && steps.every((s) => !s.blocking),
    steps,
  }
}

function Dashboard() {
  const [revision, reload] = useState(0)
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    async function inspect() {
      try {
        const { data, error } = await supabase
          .rpc('release_readiness')
          .abortSignal(controller.signal)
          .single<Snapshot>()
        if (error || !data || !Array.isArray(data.coverage)) {
          throw new Error()
        }
        if (!controller.signal.aborted) {
          setSnapshot(data)
        }
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true)
        }
      }
    }
    void inspect()
    return () => controller.abort()
  }, [revision])
  const report = snapshot && summarize(snapshot)
  function save(json: boolean) {
    if (!report) {
      return
    }
    const markdown = [
      '# Database readiness',
      report.ready ? 'Verified' : 'Blocked',
      report.checked,
      'Unexpected objects or entries ' + report.unexpected,
      ...report.steps.map(
        (s) =>
          '- ' +
          s.severity +
          ' · ' +
          s.migration +
          ' · ' +
          s.status +
          ' · after ' +
          (s.prerequisite ?? 'empty schema'),
      ),
    ]
    downloadBlob(
      new Blob([json ? JSON.stringify(report, null, 2) : markdown.join('\n')], {
        type: json ? 'application/json' : 'text/markdown',
      }),
      'database-readiness.' + (json ? 'json' : 'md'),
    )
  }
  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Database readiness</h1>
          <p className="welcome-sub">Current project · Live schema and access checks</p>
        </div>
        <Link className="btn btn-ghost" to="/super-admin">
          Organizations
        </Link>
      </section>
      <section className="task-paper">
        <div className="section-header">
          <h2 role="status">
            {failed
              ? 'Blocked · verification unavailable'
              : !report
                ? 'Checking…'
                : report.ready
                  ? 'Verified'
                  : 'Release blocked'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setSnapshot(undefined)
              setFailed(false)
              reload((n) => n + 1)
            }}
          >
            Refresh
          </button>
        </div>
        {failed && (
          <p role="alert">
            Check administrator access, connectivity and migration 045. Run the protected readiness report
            before releasing.
          </p>
        )}
        {report && (
          <>
            <p>
              {report.steps.filter((s) => !s.blocking).length} of {expected.length} steps verified ·{' '}
              {new Date(report.checked).toLocaleString()}
            </p>
            {!!report.unexpected && (
              <p role="alert">High · Review {report.unexpected} unexpected objects or registry entries.</p>
            )}
            <p>
              Resolve blockers in the order shown. Check the protected CI report before applying any
              migration. A verified baseline confirms current definitions only.
            </p>
            <div className="action-buttons">
              <button type="button" className="btn btn-ghost" onClick={() => save(false)}>
                Download Markdown
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => save(true)}>
                Download JSON
              </button>
            </div>
            <TableViewport label="Migration readiness">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Migration</th>
                    <th>Prerequisite</th>
                    <th>Severity</th>
                    <th>Verification</th>
                  </tr>
                </thead>
                <tbody>
                  {report.steps.map((s) => (
                    <tr key={s.migration}>
                      <td>{s.migration}</td>
                      <td>{s.prerequisite ?? 'Empty schema'}</td>
                      <td>{s.severity}</td>
                      <td>{s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableViewport>
          </>
        )}
      </section>
    </div>
  )
}

export default function ReadinessPage() {
  const { profile } = useAuth()
  return profile && isSuperAdmin(profile) ? (
    <Dashboard key={profile.id} />
  ) : (
    <p>Platform administrator access required.</p>
  )
}
