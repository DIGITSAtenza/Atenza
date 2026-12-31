import { describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '../../lib/apiError'
import { sampleBook } from '../../lib/financeSample'
import { project } from '../../../../shared/ledger'
import { confirmLedgerCommand, createLedgerCommandFlow, prepareLedgerCommand } from './commands'
import type { LedgerCommandExecutor, PreparedLedgerCommand } from './commands'

const view = project(sampleBook(), '9999004')

describe('ledger command preparation', () => {
  it('names a clearance permission recipient and emits no monetary amount', async () => {
    const form = new FormData()
    form.set('target', '9999002')
    form.set('note', 'grant')
    const prepared = await prepareLedgerCommand({
      form, action: 'desk', accounts: view.accounts, account: view.accounts[0],
      student: '9999004', period: view.periods[0], available: 0,
    })
    expect(prepared.command).toEqual({ action: 'desk', target: '9999002', note: 'grant' })
    const recipient = view.accounts.find((entry) => entry.person.id === '9999002')
    if (!recipient) { throw Error('Expected the sample permission recipient.') }
    expect(prepared.confirmation).toBe(`Grant clearance desk permission to ${recipient.person.name} (9999002)?`)
  })

  it('shapes a cash amount into centavos and caps it at the selected debt balance', async () => {
    const account = view.accounts.find((entry) => entry.items.some((item) => item.available >= 200))
    if (!account) { throw Error('Expected a sample account with an open balance.') }
    const item = account.items.find((entry) => entry.available >= 200)
    if (!item) { throw Error('Expected a sample account item with an open balance.') }
    const form = new FormData()
    form.set('amount', ((item.available + 100) / 100).toFixed(2))
    form.set('debt', item.id)
    form.set('target', 'cash-drawer')
    const prepared = await prepareLedgerCommand({
      form, action: 'cash', accounts: view.accounts, account,
      student: account.person.id, period: item.period, available: item.available,
    })
    expect(prepared.command).toMatchObject({ action: 'cash', cents: item.available, debt: item.id })
    expect(prepared.changeCents).toBe(100)
    expect(prepared.confirmation).toContain(`₱${(item.available / 100).toFixed(2)}`)
  })

  it('submits only after the UI confirmation accepts', () => {
    const prepared: PreparedLedgerCommand = { command: { action: 'release', student: '9999004' }, confirmation: 'Release?' }
    const confirm = vi.fn().mockReturnValue(false)
    const submit = vi.fn()
    expect(confirmLedgerCommand(prepared, confirm, submit)).toBe(false)
    expect(confirm).toHaveBeenCalledWith('Release?')
    expect(submit).not.toHaveBeenCalled()
  })

  it('trims padded amounts, rejects cash payments on zero balance, and allows zero-count reconciliation', async () => {
    const account = view.accounts.find((entry) => entry.items.some((item) => item.available >= 5000))
    if (!account) { throw Error('Expected a sample account with an open balance.') }
    const padded = new FormData()
    padded.set('amount', ' 50.00 ')
    const prepared = await prepareLedgerCommand({
      form: padded, action: 'cash', accounts: view.accounts, account,
      student: account.person.id, period: view.periods[0], available: 5000,
    })
    expect(prepared.command.cents).toBe(5000)

    const zeroBalance = new FormData()
    zeroBalance.set('amount', '50')
    await expect(prepareLedgerCommand({
      form: zeroBalance, action: 'cash', accounts: view.accounts, account,
      student: account.person.id, period: view.periods[0], available: 0,
    })).rejects.toThrow(/No available balance/)

    const reconcileZero = new FormData()
    reconcileZero.set('target', 'GCash')
    reconcileZero.set('amount', '0')
    reconcileZero.set('note', 'Drawer empty')
    const rec = await prepareLedgerCommand({
      form: reconcileZero, action: 'reconcile', accounts: view.accounts, account,
      student: account.person.id, period: view.periods[0], available: 0,
    })
    expect(rec.command).toEqual({ action: 'reconcile', target: 'GCash', cents: 0, note: 'Drawer empty' })
  })
})

describe('ledger command flow', () => {
  it('reuses request identity after an uncertain result and preserves batch order', async () => {
    const createRequest = vi.fn(() => 'request-1')
    const submit = createLedgerCommandFlow(createRequest)
    const commands = [{ action: 'confirm', parent: 'gcash-1' }, { action: 'release', student: '9999004' }]
    const execute = vi.fn<LedgerCommandExecutor>()
    execute.mockRejectedValueOnce(new Error('connection lost'))
    execute.mockResolvedValueOnce(view)
    await expect(submit(commands, view.revision, execute)).rejects.toThrow('connection lost')
    await expect(submit(commands, view.revision, execute)).resolves.toBe(view)
    expect(execute.mock.calls.map(([request]) => request)).toEqual(['request-1', 'request-1'])
    expect(execute.mock.calls[1]?.[1]).toEqual(commands)
  })

  it('discards a stale request identity after a revision conflict', async () => {
    let index = 0
    const submit = createLedgerCommandFlow(() => `request-${++index}`)
    const execute = vi.fn<LedgerCommandExecutor>()
    execute.mockRejectedValueOnce(new ApiRequestError('stale', 409))
    execute.mockResolvedValueOnce(view)
    const commands = [{ action: 'cash', student: '9999004', cents: 100 }]
    await expect(submit(commands, view.revision, execute)).rejects.toThrow(/Refresh and review/)
    await submit(commands, view.revision, execute)
    expect(execute.mock.calls.map(([request]) => request)).toEqual(['request-1', 'request-2'])
  })
})
