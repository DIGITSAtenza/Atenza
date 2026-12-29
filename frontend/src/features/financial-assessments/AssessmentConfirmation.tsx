import Modal from '../../components/Modal'
import type { Period } from './model'
import { date, label, money } from './model'
import type { Command } from './commands'

const buttons = {
  open: 'Open clearance', propose: 'Submit proposal', approve: 'Approve contribution',
  decline: 'Decline proposal', sync: 'Check eligibility',
}

export function AssessmentConfirmation({ command, period, cancel, confirm }: {
  command: Command; period: Period; cancel: () => void; confirm: () => void
}) {
  const { action, title, cents, kind, deadline, audience } = command
  const consequence = {
    propose: 'This sends the proposal for approval. No charges will be issued now.',
    decline: 'This closes the proposal without issuing charges.',
    open: 'Each eligible student will be charged once.',
    sync: 'Only newly eligible students without this charge will be charged.',
    approve: kind === 'voluntary' ? 'Participation is voluntary. No mandatory charges will be issued.'
      : 'Eligible students will receive this charge.',
  }
  return (
    <Modal titleId="assessment-title" dismiss={cancel}>
      <div className="modal-content case-list">
        <h2 id="assessment-title">{buttons[action]}?</h2>
        <p><strong>{title}</strong> · {label(period)}</p>
        <p>{money(cents)} per student · {kind === 'voluntary' ? 'Voluntary' : 'Required'}</p>
        <p>Audience: {audience === 'participants' ? 'Participants with attendance scans' : 'Eligible enrolled students'}</p>
        {deadline && <p>Due {date(deadline)}</p>}
        <p>{consequence[action]}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={cancel}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={confirm}>{buttons[action]}</button>
        </div>
      </div>
    </Modal>
  )
}
