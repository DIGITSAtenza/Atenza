import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { canAccessAdminPanel } from '../lib/types'
import { tableWrap } from '../lib/ui'
import Modal from '../components/Modal'
import { columns, mapping, required } from '../features/student-import/model'
import type { Mapping, Row } from '../features/student-import/model'
import { corrections, download, imports, messages, template } from '../features/student-import/commands'
import type { History, Result, Status } from '../features/student-import/commands'

export default function BulkImportPage() {
  const { profile, roles } = useAuth()
  if (!profile || !canAccessAdminPanel(profile, roles)) {
    return <p className="empty-state">Administrator access required.</p>
  }
  return <Console key={profile.org_id + '/' + profile.id} org={profile.org_id} actor={profile.id} />
}

function Console({ org, actor }: { org: number; actor: number }) {
  const [version, reset] = useState(0)
  const [history, setHistory] = useState<History[]>([])
  const [failed, setFailed] = useState(false)
  const [refresh, reload] = useState(0)
  const api = useMemo(() => imports(org, actor), [org, actor])
  useEffect(() => {
    let current = true
    void api
      .history()
      .then((items) => {
        if (current) {
          setHistory(items)
          setFailed(false)
        }
      })
      .catch(() => {
        if (current) {
          setFailed(true)
        }
      })
    return () => {
      current = false
    }
  }, [api, refresh])
  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Bulk student import</h1>
          <p className="welcome-sub">Organization #{org} · Existing profiles and roles stay unchanged.</p>
        </div>
        <Link className="btn btn-ghost" to="/admin">
          Administration
        </Link>
      </section>
      <ImportSteps
        key={version}
        api={api}
        reset={() => reset((n) => n + 1)}
        refresh={() => reload((n) => n + 1)}
      />
      <section className="task-paper">
        <div className="section-header">
          <h2>Recent imports</h2>
          <button type="button" className="btn btn-ghost" onClick={() => reload((n) => n + 1)}>
            Refresh
          </button>
        </div>
        {failed && <p role="alert">History unavailable. Refresh to try again.</p>}
        {!history.length && !failed && <p>No completed imports.</p>}
        {history.map((h) => (
          <p key={h.at}>
            <strong>{h.file}</strong> · {h.actor} · {new Date(h.at).toLocaleString()}
            <br />
            {h.counts.created} created · {h.counts.linked} memberships added · {h.counts.skipped} skipped
          </p>
        ))}
      </section>
    </div>
  )
}

interface WorkerUpdate {
  headers?: string[]
  total?: number
  progress?: number
  rows?: Row[]
  error?: string
}
const steps = ['Upload', 'Validate', 'Review', 'Results']
function ImportSteps({
  api,
  reset,
  refresh,
}: {
  api: ReturnType<typeof imports>
  reset: () => void
  refresh: () => void
}) {
  const worker = useRef<Worker | null>(null)
  const request = useRef('')
  const sending = useRef(false)
  const [file, setFile] = useState('')
  const [headers, setHeaders] = useState<string[]>([])
  const [map, setMap] = useState<Mapping>(() => mapping([]))
  const [total, setTotal] = useState(0)
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [statuses, setStatuses] = useState<Status[]>([])
  const [links, setLinks] = useState(new Set<number>())
  const [result, setResult] = useState<Result>()
  const [confirm, setConfirm] = useState(false)
  const [frozen, setFrozen] = useState(false)
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState('all')
  useEffect(() => () => worker.current?.terminate(), [])
  function fail(reason: unknown) {
    setBusy('')
    setError(
      reason instanceof Error ? reason.message : 'Unable to read the file. Check its format and try again.',
    )
  }
  function pick(input: File) {
    setFile(input.name)
    setBusy('Reading file')
    try {
      const task = new Worker(new URL('../features/student-import/validation.worker.ts', import.meta.url), {
        type: 'module',
      })
      worker.current = task
      task.onerror = () => fail(null)
      task.onmessage = ({ data }: MessageEvent<WorkerUpdate>) => {
        if (data.error) {
          fail(new Error(data.error))
          return
        }
        if (data.headers) {
          setHeaders(data.headers)
          setMap(mapping(data.headers))
          setTotal(data.total ?? 0)
          setBusy('')
        }
        if (data.progress !== undefined) {
          setProgress(data.progress)
        }
        if (data.rows) {
          setRows(data.rows)
          task.terminate()
          void preview(data.rows, input.name)
        }
      }
      task.postMessage({ file: input })
    } catch (error) {
      fail(error)
    }
  }
  async function preview(records: Row[], name = file) {
    setBusy('Checking memberships')
    setError('')
    try {
      const response = await api.submit(records, name)
      setStatuses(
        records.map((r, i) =>
          r.issues.some((issue) => issue.startsWith('Duplicate')) ? 'duplicate' : response.statuses[i],
        ),
      )
      setBusy('')
    } catch (error) {
      fail(error)
    }
  }
  async function commit() {
    if (sending.current) {
      return
    }
    sending.current = true
    request.current ||= crypto.randomUUID()
    setFrozen(true)
    setConfirm(false)
    setBusy('Importing')
    setError('')
    try {
      const response = await api.submit(rows, file, { key: request.current, statuses, links })
      setResult(response)
      setStatuses(response.statuses.map((status, i) => (statuses[i] === 'duplicate' ? 'duplicate' : status)))
      setPage(0)
      setFilter('all')
      setBusy('')
      refresh()
    } catch (error) {
      fail(error)
      refresh()
    } finally {
      sending.current = false
    }
  }
  const step = result ? 3 : statuses.length ? 2 : file ? 1 : 0
  const creates = statuses.filter((s) => s === 'create').length
  const summary = result
    ? result.created +
      ' profiles created · ' +
      result.linked +
      ' memberships added · ' +
      result.skipped +
      ' skipped'
    : creates +
      ' profiles to create · ' +
      links.size +
      ' memberships to add · ' +
      (rows.length - creates - links.size) +
      ' to skip'
  const selected = columns.map((k) => map[k]).filter((n) => n >= 0)
  const ready = required.every((k) => map[k] >= 0) && new Set(selected).size === selected.length
  const visible = rows
    .map((row, index) => ({ row, index }))
    .filter(({ index }) => filter === 'all' || statuses[index] === filter)
  return (
    <section className="task-paper">
      <div className="section-header">
        <h2>
          {step + 1} of 4 · {steps[step]}
        </h2>
        {file && busy !== 'Importing' && (
          <button type="button" className="btn btn-ghost" onClick={reset}>
            {result ? 'New import' : frozen ? 'Start over' : 'Cancel'}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="flash-message flash-danger">
          {error}
        </p>
      )}
      {busy && (
        <p role="status">
          {busy}… <progress max={total || 1} value={busy === 'Validating' ? progress : undefined} />
        </p>
      )}
      {!file && (
        <>
          <p>
            Choose a UTF-8 CSV or a single-sheet XLSX file. Maximum 5 MB and 5,000 students. Keep IDs as text.
            Use a filename without personal information.
          </p>
          <div className="action-buttons">
            {['CSV', 'Excel'].map((format) => (
              <button
                type="button"
                className="btn btn-ghost"
                key={format}
                onClick={() => {
                  void template(format === 'Excel').catch(fail)
                }}
              >
                {format} template
              </button>
            ))}
          </div>
          <label>
            Student roster{' '}
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) {
                  pick(f)
                }
              }}
            />
          </label>
        </>
      )}
      {file && (
        <p>
          <strong>{file}</strong>
          {total > 0 && ' · ' + total + ' records'}
        </p>
      )}
      {!!headers.length && !rows.length && !busy && (
        <form
          className="prov-form"
          onSubmit={(e) => {
            e.preventDefault()
            setBusy('Validating')
            setError('')
            worker.current?.postMessage({ mapping: map })
          }}
        >
          <p>Match each required field (*) to a different column.</p>
          {columns.map((key) => (
            <label key={key} className="form-row">
              {key.replaceAll('_', ' ')} {required.includes(key) ? '*' : ''}
              <select value={map[key]} onChange={(e) => setMap({ ...map, [key]: Number(e.target.value) })}>
                <option value={-1}>Unmapped</option>
                {headers.map((h, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {h}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button className="btn btn-primary" type="submit" disabled={!ready}>
            Validate rows
          </button>
        </form>
      )}
      {!!rows.length && !statuses.length && !busy && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            void preview(rows)
          }}
        >
          Retry preview
        </button>
      )}
      {!!statuses.length && (
        <>
          <p role="status">
            <strong>{summary}</strong>
          </p>
          {!result && (
            <p>
              Only matches with the same ID, first and last names, and confirmed email selected below will
              join as regular members. Invalid rows and existing memberships are skipped.
            </p>
          )}
          <div className="action-buttons">
            <label>
              Show{' '}
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value)
                  setPage(0)
                }}
              >
                <option value="all">All records</option>
                {Array.from(new Set(statuses), (s) => (
                  <option key={s} value={s}>
                    {s} ({statuses.filter((v) => v === s).length})
                  </option>
                ))}
              </select>
            </label>
            {result && (
              <button
                className="btn btn-ghost"
                type="button"
                onClick={() => download(corrections(rows, statuses), 'student-corrections')}
              >
                Download corrections
              </button>
            )}
          </div>
          <div className={tableWrap}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Student ID</th>
                  <th>Name</th>
                  <th>Section</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(page * 50, page * 50 + 50).map(({ row, index }) => (
                  <tr key={row.number}>
                    <td>{row.number}</td>
                    <td>{row.values.student_id}</td>
                    <td>
                      {row.values.last_name}, {row.values.first_name}
                    </td>
                    <td>{row.values.section}</td>
                    <td>
                      {statuses[index] === 'link' ? (
                        <label>
                          <input
                            type="checkbox"
                            checked={links.has(index)}
                            disabled={frozen}
                            onChange={(e) => {
                              const next = new Set(links)
                              if (e.target.checked) {
                                next.add(index)
                              } else {
                                next.delete(index)
                              }
                              setLinks(next)
                            }}
                          />
                          {messages.link}
                        </label>
                      ) : (
                        row.issues.join(' · ') || messages[statuses[index]]
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="action-buttons">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {page + 1} of {Math.ceil(visible.length / 50)}
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={(page + 1) * 50 >= visible.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
            {!result && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!!busy || creates + links.size === 0}
                onClick={() => setConfirm(true)}
              >
                {frozen ? 'Retry same import' : 'Review import'}
              </button>
            )}
            {!result && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => download(corrections(rows, statuses), 'student-corrections')}
              >
                Download corrections
              </button>
            )}
          </div>
        </>
      )}
      {confirm && (
        <Modal titleId="import-title" dismiss={() => setConfirm(false)}>
          <div className="modal-content case-list">
            <h2 id="import-title">Import {file}?</h2>
            <strong>{summary}</strong>
            <p>
              Records that changed since review will be skipped. This action creates no administrator or
              officer privileges.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirm(false)}>
                Go back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  void commit()
                }}
              >
                Confirm import
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
