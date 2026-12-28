import { useReviewRevision, useReviews } from '../features/attendance-reviews/ReviewProvider'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { createToken, isoNow, roleLabel } from '../features/ledger/format'
import { createLedgerCommandFlow } from '../features/ledger/commands'
import { LedgerDesk } from '../features/ledger/LedgerDesk'
import { apiRequest } from '../lib/api'
import { sampleBook } from '../lib/financeSample'
import { post, project } from '../../../shared/ledger'
import type { Command, View } from '../../../shared/ledger'
import './ledger.css'

export default function LedgerPage({ demo = false }: { demo?: boolean }) {
  const { profile } = useAuth()
  const reviews = useReviews()
  const revision = useReviewRevision('clearance')
  const [sample, setSample] = useState(sampleBook)
  const [view, setView] = useState<View | undefined>(() => (demo ? project(sample, '9999004') : undefined))
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitCommands] = useState(() => createLedgerCommandFlow(createToken))
  const org = profile?.org_id

  useEffect(() => {
    if (demo || !org) {
      return
    }
    let active = true
    apiRequest<View>('/api/finance', { method: 'POST', body: JSON.stringify({ org }) })
      .then((result) => {
        if (active) {
          setView(result)
        }
      })
      .catch(() => {
        if (active) {
          setError(
            'Couldn’t load payment records. Check your connection and refresh. If this continues, contact your treasurer.',
          )
        }
      })
    return () => {
      active = false
    }
  }, [org, demo, revision])

  function switchTo(id: string) {
    setView(project(sample, id))
    setError('')
    setStatus('')
  }

  async function send(commands: Command[]) {
    if (!view || busy || !commands.length) {
      return
    }
    setError('')
    setStatus('')
    setBusy(true)
    try {
      const next = await submitCommands(commands, view.revision, async (request, batch, revision) => {
        if (demo) {
          const nextBook = structuredClone(sample)
          batch.forEach((command, index) => post(nextBook, view.p.id, command, `${request}:${index + 1}`, isoNow()))
          setSample(nextBook)
          return project(nextBook, view.p.id)
        }
        if (!navigator.onLine) { throw new Error('Reconnect and refresh before recording a payment.') }
        return apiRequest<View>('/api/finance', {
          method: 'POST', body: JSON.stringify({ org, request, commands: batch, revision }),
        })
      })
      setView(next)
      if (!demo) { reviews.financialChange('') }
      setStatus(
        `Recorded ${commands.length} ${commands[0].action} ${commands.length === 1 ? 'entry' : 'entries'}. See Activity for details.`,
      )
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'Unable to save. Refresh and check Activity.')
    } finally {
      setBusy(false)
    }
  }

  const Container = demo ? 'main' : 'div'
  return (
    <Container className={demo ? 'ledger' : 'ledger campus-task campus-finance'}>
      <header className="admin-section no-print">
        <div className="task-heading">
          <h1>{demo ? 'Finance test desk' : 'Finance'}</h1>
          {demo && <Link to="/finance/desk">Signed-in workspace</Link>}
        </div>
        {demo && view ? (
          <>
            <p>Sample data only. Switch roles to continue a transaction. Reload to reset.</p>
            <label>
              Act as
              <select value={view.p.id} onChange={(e) => switchTo(e.target.value)}>
                {sample.people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {roleLabel(person)} · {person.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <nav className="task-tabs" aria-label="Finance sections">
            <Link to="/finance">My charges</Link>
            <Link to="/finance/desk" aria-current="page">
              Payments &amp; clearance
            </Link>
          </nav>
        )}
      </header>
      {!demo && (
        <button
          type="button"
          className="btn btn-ghost no-print"
          disabled={busy}
          onClick={() => window.location.reload()}
        >
          Refresh records
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <div role="status">{busy ? 'Saving…' : status}</div>
      {view && (
        <fieldset disabled={busy}>
          <LedgerDesk key={`${org ?? 'demo'}:${view.p.id}`} view={view} send={send} fail={setError} />
        </fieldset>
      )}
    </Container>
  )
}
