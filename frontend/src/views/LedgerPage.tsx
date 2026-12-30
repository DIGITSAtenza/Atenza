import { ActionFeedback } from '../components/ActionFeedback'
import { useReviewRevision, useReviews } from '../features/attendance-reviews/ReviewProvider'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { createToken, isoNow, money, roleLabel } from '../features/ledger/format'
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

  async function send(commands: Command[], onSaved?: (entryId: string) => void) {
    if (!view || busy || !commands.length) {
      return
    }
    setError('')
    setStatus('')
    setBusy(true)
    try {
      let entryId = ''
      const next = await submitCommands(commands, view.revision, async (request, batch, revision) => {
        entryId = request + ':1'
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
      const entry = next.history.find((row) => row.id === entryId)
      setStatus(entry?.action === 'cash'
        ? 'Cash payment recorded · ' + money(entry.cents) + ' · ' + entry.student
        : 'Saved ' + commands.length + (commands.length === 1 ? ' entry.' : ' entries.') + ' See Activity for details.')
      onSaved?.(entryId)
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'Unable to save. Refresh and check Activity.')
    } finally {
      setBusy(false)
    }
  }

  const Container = demo ? 'main' : 'div'
  return (
    <Container className={demo ? 'ledger' : 'ledger campus-task campus-finance'}>
      <header className="ledger-header no-print">
        <div className="task-heading">
          <h1>{demo ? 'Finance test desk' : 'Finance'}</h1>
          {demo ? <Link to="/finance/desk">Signed-in workspace</Link> : (
            <button type="button" className="btn btn-ghost" aria-label="Refresh records"
              disabled={busy} onClick={() => window.location.reload()}>
              <RefreshCw aria-hidden="true" /> Refresh
            </button>
          )}
        </div>
        {demo && view ? (
          <>
            <p>Sample data only. Switch roles to continue a transaction. Reload to reset.</p>
            <label>
              Act as
              <select disabled={busy} value={view.p.id} onChange={(e) => switchTo(e.target.value)}>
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
      <ActionFeedback error={error} notice={status}
        pending={busy ? 'Saving…' : !view && !error ? 'Loading payment records…' : undefined} />
      {view && (
        <fieldset disabled={busy}>
          <LedgerDesk key={`${org ?? 'demo'}:${view.p.id}`} view={view} send={send} fail={setError} />
        </fieldset>
      )}
    </Container>
  )
}
