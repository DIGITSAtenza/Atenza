import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Lock, Upload } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { canAccessAdminPanel } from '../lib/types'
import { supabase } from '../lib/supabase'
import { parseCsv } from '../lib/csv'
import { downloadBlob } from '../lib/reports'
import { tableWrap } from '../lib/ui'

const TEMPLATE_ROWS = [
  'student_id,last_name,first_name,middle_initial,section,year_level,gender,date_of_birth,email,contact',
  '2402417,Marasigan,Juan,M,AI34,3rd Year,Male,2004-01-15,juan@example.com,09123456789',
  '2402418,Doe,Jane,A,AI34,3rd Year,Female,2004-03-22,jane@example.com,09987654321',
].join('\n')

interface BulkImportSummary {
  inserted?: number
  skipped?: number
}

function formatImportResult(data: unknown): string {
  if (data && typeof data === 'object') {
    const summary = data as BulkImportSummary
    const inserted = typeof summary.inserted === 'number' ? summary.inserted : null
    const skipped = typeof summary.skipped === 'number' ? summary.skipped : null
    if (inserted !== null || skipped !== null) {
      const parts: string[] = []
      if (inserted !== null) {
        parts.push(`${inserted} inserted`)
      }
      if (skipped !== null) {
        parts.push(`${skipped} skipped`)
      }
      return `Import complete: ${parts.join(', ')}.`
    }
  }
  if (typeof data === 'number') {
    return `Import complete: ${data} profile(s) processed.`
  }
  return 'Import complete.'
}

export default function BulkImportPage() {
  const { profile, roles } = useAuth()
  const allowed = canAccessAdminPanel(profile, roles)
  const [rows, setRows] = useState<Record<string, string>[]>([])
  const [fileName, setFileName] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (!allowed) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon"><Lock aria-hidden="true" /></div>
        <p><strong>Admin only</strong><br />Bulk import is restricted to admins.</p>
      </div>
    )
  }

  function downloadTemplate() {
    downloadBlob(new Blob([TEMPLATE_ROWS], { type: 'text/csv;charset=utf-8' }), 'DIGITS_Bulk_Template.csv')
  }

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null)
    setNotice(null)
    setRows([])
    const file = e.target.files?.[0]
    if (!file) {
      setFileName(null)
      return
    }
    setFileName(file.name)
    if (/\.xlsx?$/i.test(file.name)) {
      setError('Excel files must be exported to CSV first (File → Save As → CSV).')
      return
    }
    const text = await file.text()
    const parsed = parseCsv(text)
    if (parsed.length === 0) {
      setError('No rows found. Check the header row matches the template.')
      return
    }
    setRows(parsed)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (rows.length === 0) {
      setError('Choose a CSV file with at least one student row.')
      return
    }
    const missing = rows.findIndex((r) => !r.student_id || !r.last_name || !r.first_name || !r.section || !r.year_level || !r.gender)
    if (missing >= 0) {
      setError(`Row ${missing + 2} is missing a required column (student_id, last_name, first_name, section, year_level, gender).`)
      return
    }
    setLoading(true)
    const { data, error: err } = await supabase.rpc('bulk_import_profiles', { p_rows: rows })
    setLoading(false)
    if (err) {
      setError(err.message)
      return
    }
    setNotice(formatImportResult(data))
  }

  return (
    <div className="campus-task campus-management">
      <section className="task-heading">
        <div>
          <h1>Bulk student import</h1>
          <p className="welcome-sub">Upload a CSV roster — existing Student IDs are skipped safely</p>
        </div>
        <Link to="/admin" className="btn btn-ghost">← Administration</Link>
      </section>

      {error && <div className="flash-message flash-danger" role="alert">{error}</div>}
      {notice && <div className="flash-message flash-success" role="status">{notice}</div>}

      <section className="task-paper">
        <h2 style={{ marginBottom: 10 }}>Template &amp; rules</h2>
        <p className="small muted" style={{ marginBottom: 10 }}>
          Columns required: <code>student_id</code> (7 digits), <code>last_name</code>, <code>first_name</code>,{' '}
          <code>section</code>, <code>year_level</code>, <code>gender</code>. Optional: <code>middle_initial</code>,{' '}
          <code>date_of_birth</code>, <code>email</code>, <code>contact</code>. Existing Student IDs are skipped.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button type="button" className="btn btn-sm btn-primary" onClick={downloadTemplate}>
            <Download size={16} aria-hidden="true" /> Download template (.csv)
          </button>
          <Link to="/archive" className="btn btn-sm btn-ghost">Check archive reports</Link>
        </div>
        <div className={`table-responsive ${tableWrap}`} role="region" aria-label="Sample CSV template columns" tabIndex={0}>
          <table className="admin-table" style={{ minWidth: 520, fontSize: 12 }}>
            <thead>
              <tr>
                <th>student_id</th>
                <th>last_name</th>
                <th>first_name</th>
                <th>section</th>
                <th>year_level</th>
                <th>gender</th>
                <th>email</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>2402417</td><td>Marasigan</td><td>Juan</td><td>AI34</td><td>3rd Year</td><td>Male</td><td>juan@example.com</td></tr>
              <tr><td>2402418</td><td>Doe</td><td>Jane</td><td>AI34</td><td>3rd Year</td><td>Female</td><td>jane@example.com</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="task-paper">
        <div className="section-header">
          <h2>Upload file</h2>
          <span className="badge badge-muted">{rows.length} rows</span>
        </div>
        <form onSubmit={(e) => { void submit(e) }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-group">
            <label htmlFor="bulk-file">CSV File *</label>
            <input
              type="file"
              id="bulk-file"
              accept=".csv,text/csv"
              required
              onChange={(e) => { void pickFile(e) }}
              style={{ padding: 10, border: '1.5px dashed var(--border-2)', borderRadius: 10, background: 'var(--surface-2)', width: '100%' }}
            />
            <small>
              {fileName ? `Selected: ${fileName}` : 'Max ~2k rows per upload. Existing Student IDs are skipped.'}
            </small>
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading || rows.length === 0}>
            <Upload size={16} aria-hidden="true" /> {loading ? 'Importing…' : 'Import students'}
          </button>
          <p className="small muted">
            Imported profiles are linked when students register or sign in with their verified school email, or after an
            administrator verifies their identity and assigns their email.
          </p>
        </form>

        {rows.length > 0 && (
          <div className={`table-responsive ${tableWrap}`} role="region" aria-label="CSV upload preview" tabIndex={0} style={{ marginTop: 14 }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Student ID</th>
                  <th>Name</th>
                  <th>Section</th>
                  <th>Year</th>
                  <th>Email</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 25).map((r, i) => (
                  <tr key={`${r.student_id}-${i}`}>
                    <td>{i + 1}</td>
                    <td>{r.student_id}</td>
                    <td>{r.last_name}, {r.first_name}</td>
                    <td>{r.section}</td>
                    <td>{r.year_level}</td>
                    <td className="small muted">{r.email || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 25 && <p className="small muted" style={{ marginTop: 8, paddingInline: 12 }}>Showing first 25 of {rows.length} rows.</p>}
          </div>
        )}
      </section>

      <section className="task-paper">
        <h3 style={{ fontSize: 14, fontWeight: 800, color: 'var(--campus-accent, var(--maroon))', marginBottom: 6 }}>How students activate imported profiles</h3>
        <p className="small muted">
          No passwords or welcome emails are generated during CSV import. Include each student&apos;s verified school email so
          they can link their profile automatically when registering or signing in through Supabase Auth. If an email is
          omitted, an administrator must verify the student and add their email in Administration before linking.
        </p>
      </section>
    </div>
  )
}
