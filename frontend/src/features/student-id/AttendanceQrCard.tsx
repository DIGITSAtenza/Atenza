import { Download, Maximize2 } from 'lucide-react'
import type { DownloadState, PreparedQrCode } from './model'

interface Props {
  code: PreparedQrCode
  downloadState: DownloadState
  onEnlarge: () => void
  onSaveOffline: () => void
}

export default function AttendanceQrCard({
  code,
  downloadState,
  onEnlarge,
  onSaveOffline,
}: Props) {
  const { event, src } = code
  const saving = downloadState.status === 'saving'

  return (
    <div className="id-code">
      <button type="button" aria-label="Enlarge QR code" onClick={onEnlarge}>
        <img id="qrImage" src={src} alt="Attendance QR code" />
        <span>
          <Maximize2 aria-hidden="true" /> Enlarge
        </span>
      </button>
      <h3>{event.event_name}</h3>
      <p>{event.event_date} · {event.venue || 'Venue to be confirmed'}</p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={saving}
        onClick={onSaveOffline}
      >
        <Download aria-hidden="true" /> {saving ? 'Saving QR…' : 'Save QR for offline use'}
      </button>
      {downloadState.status === 'saved' && (
        <p className="small muted" role="status">{downloadState.message}</p>
      )}
      {downloadState.status === 'error' && (
        <p className="small" role="alert">{downloadState.message}</p>
      )}
      <small>
        Keep this code private. It contains your name, student number and section. Show it only to the attendance officer.
      </small>
    </div>
  )
}
