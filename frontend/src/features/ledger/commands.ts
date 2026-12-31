import { centavos, formatLedgerConfirmation } from '../../lib/finance'
import type { Command, View } from '../../../../shared/ledger'
import { ApiRequestError } from '../../lib/apiError'
import { compressScreenshot } from './files'
import { personName } from './format'
import type { Account } from './format'

export interface PreparedLedgerCommand {
  command: Command
  confirmation: string
  changeCents?: number
}

export function confirmLedgerCommand(
  prepared: PreparedLedgerCommand,
  confirm: (message: string) => boolean,
  submit: (command: Command) => void,
): boolean {
  if (!confirm(prepared.confirmation)) { return false }
  submit(prepared.command)
  return true
}

interface PrepareLedgerCommandInput {
  form: FormData
  action: string
  accounts: Account[]
  account: Account
  student: string
  period: string
  available: number
}

export async function prepareLedgerCommand({ form, action, accounts, account, student, period, available }: PrepareLedgerCommandInput): Promise<PreparedLedgerCommand> {
  const field = (key: string) => String(form.get(key) ?? '')
  const note = field('note')
  const item = field('debt')
  const target = field('target')
  const studentName = personName(accounts, student)

  if (action === 'desk') {
    if (!target) { throw Error('Choose an account for clearance desk access.') }
    return {
      command: { action, target, note },
      confirmation: formatLedgerConfirmation({ action, studentName, targetId: target, targetName: personName(accounts, target), note }),
    }
  }
  if (action === 'grant') {
    if (!target || !item) { throw Error('Choose a representative and campaign.') }
    const campaign = accounts.flatMap((entry) => entry.items).find((row) => row.campaign === item)
    return {
      command: { action, target, debt: item, note },
      confirmation: formatLedgerConfirmation({
        action, studentName, targetId: target, targetName: personName(accounts, target), note,
        campaignLabel: campaign ? `${campaign.period} · ${campaign.title}` : item,
      }),
    }
  }
  if (action === 'close') {
    return { command: { action, period, note }, confirmation: formatLedgerConfirmation({ action, studentName, period }) }
  }

  const cents = centavos(field('amount').trim() || '0')
  const limit = item ? (account.items.find((row) => row.id === item)?.available ?? 0) : available
  const change = action === 'cash' ? Math.max(0, cents - limit) : 0
  const appliedCents = cents - change
  if (action !== 'reconcile' && appliedCents <= 0) {
    throw Error(
      cents > 0 && limit <= 0
        ? 'No available balance for the selected charge.'
        : 'Enter a positive peso amount.',
    )
  }
  const file = form.get('proof')
  const proof = file && typeof file !== 'string' && file.size ? await compressScreenshot(file) : undefined
  const command: Command = action === 'transfer' || action === 'reconcile'
    ? { action, target, cents, note }
    : { action, student, period, debt: item, target, cents: appliedCents, ref: field('ref'), note, proof }
  return {
    command,
    changeCents: change,
    confirmation: formatLedgerConfirmation({
      action, studentName, targetId: target, targetName: target ? personName(accounts, target) : '',
      period, appliedCents, changeCents: change,
    }),
  }
}

export class LedgerRevisionConflict extends Error {
  constructor() {
    super('Records changed. Refresh and review the current ledger before submitting again.')
    this.name = 'LedgerRevisionConflict'
  }
}

export type LedgerCommandExecutor = (request: string, commands: Command[], revision: string) => Promise<View>
type CreateRequest = () => string

export function createLedgerCommandFlow(createRequest: CreateRequest) {
  const requests = new Map<string, string>()
  return async function submit(commands: Command[], revision: string, execute: LedgerCommandExecutor): Promise<View> {
    if (!commands.length) { throw Error('No ledger command to submit.') }
    const key = JSON.stringify([revision, commands])
    let request = requests.get(key)
    if (!request) {
      request = createRequest()
      requests.set(key, request)
    }
    try {
      const result = await execute(request, commands, revision)
      requests.delete(key)
      return result
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) {
        requests.delete(key)
        throw new LedgerRevisionConflict()
      }
      throw error
    }
  }
}
