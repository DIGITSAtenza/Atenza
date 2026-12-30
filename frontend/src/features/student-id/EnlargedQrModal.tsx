import { X } from 'lucide-react'
import Modal from '../../components/Modal'
import { fullName } from '../../lib/types'
import type { UserProfile } from '../../lib/types'
import type { PreparedQrCode } from './model'

interface Props {
  profile: UserProfile
  code: PreparedQrCode
  onClose: () => void
}

export default function EnlargedQrModal({ profile, code, onClose }: Props) {
  return (
    <Modal titleId="id-event" dismiss={onClose}>
      <div className="modal-content id-expanded">
        <div className="task-heading">
          <h2 id="id-event">{code.event.event_name}</h2>
          <button
            type="button"
            className="campus-round"
            aria-label="Close enlarged QR"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <img src={code.src} alt="Enlarged attendance QR code" />
        <strong>{fullName(profile)} · {profile.section}</strong>
        <small>Show this code only to the attendance officer.</small>
      </div>
    </Modal>
  )
}
