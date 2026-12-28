import type { useReportExport } from './useReportExport'

export default function ReportStatus({ report }: { report: ReturnType<typeof useReportExport> }) {
  const { busy, saving, progress, message, retry, cancel, run } = report
  if (!busy && !message) { return null }
  return <div className="flash-message" role="status">
    {saving ? 'Saving export history…' : busy ? `${progress} records retrieved. ` : message}
    {busy && !saving && <button type="button" className="btn btn-sm" onClick={cancel}>Cancel</button>}
    {retry && <button type="button" className="btn btn-sm" onClick={() => void run(retry)}>Retry</button>}
  </div>
}
