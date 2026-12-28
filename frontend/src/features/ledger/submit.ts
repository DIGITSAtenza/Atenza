import { centavos, formatLedgerConfirmation } from '../../lib/finance'
import type { Command } from '../../../../shared/ledger'
import { compressScreenshot } from './files'
import { personName } from './format'
import type { Account } from './format'

interface ProcessLedgerFormInput {
  form: FormData
  action: string
  accounts: Account[]
  account: Account
  student: string
  period: string
  available: number
  dispatch: (command: Command) => void
  fail: (message: string) => void
}

export async function processLedgerForm({
  form,
  action,
  accounts,
  account,
  student,
  period,
  available,
  dispatch,
  fail,
}: ProcessLedgerFormInput): Promise<void> {
  const field = (key: string) => String(form.get(key) ?? '')
  try {
    const note = field('note')
    const item = field('debt')
    const target = field('target')
    const studentName = personName(accounts, student)

    if (action === 'desk') {
      if (!target) {
        fail('Choose an account for clearance desk access.')
        return
      }
      if (
        window.confirm(
          formatLedgerConfirmation({
            action,
            studentName,
            targetId: target,
            targetName: personName(accounts, target),
            note,
          }),
        )
      ) {
        dispatch({ action, target, note })
      }
      return
    }

    if (action === 'grant') {
      if (!target || !item) {
        fail('Choose a representative and campaign.')
        return
      }
      const campaign = accounts.flatMap((entry) => entry.items).find((row) => row.campaign === item)
      if (
        window.confirm(
          formatLedgerConfirmation({
            action,
            studentName,
            targetId: target,
            targetName: personName(accounts, target),
            note,
            campaignLabel: campaign ? `${campaign.period} · ${campaign.title}` : item,
          }),
        )
      ) {
        dispatch({ action, target, debt: item, note })
      }
      return
    }

    if (action === 'close') {
      if (window.confirm(formatLedgerConfirmation({ action, studentName, period }))) {
        dispatch({ action, period, note })
      }
      return
    }

    const cents = centavos(field('amount') || '0')
    const limit = item ? (account.items.find((row) => row.id === item)?.available ?? 0) : available
    const change = action === 'cash' ? Math.max(0, cents - limit) : 0
    const file = form.get('proof')
    const proof = file && typeof file !== 'string' && file.size ? await compressScreenshot(file) : undefined
    const appliedCents = cents - change
    if (
      window.confirm(
        formatLedgerConfirmation({
          action,
          studentName,
          targetId: target,
          targetName: target ? personName(accounts, target) : '',
          period,
          appliedCents,
          changeCents: change,
        }),
      )
    ) {
      if (action === 'transfer' || action === 'reconcile') {
        dispatch({ action, target, cents, note })
      } else {
        dispatch({
          action,
          student,
          period,
          debt: item,
          target,
          cents: appliedCents,
          ref: field('ref'),
          note,
          proof,
        })
      }
    }
  } catch {
    fail('Check the image and enter a valid amount with up to two decimal places.')
  }
}
