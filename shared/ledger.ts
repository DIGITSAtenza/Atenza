// The staging simulator and authenticated Worker execute the same commands.
// Money is always integer centavos. A browser never posts a ledger or an identity.
export interface Person {
  id: string
  name: string
  section: string
  year: string
  roles: string[]
  admin: boolean
}
export interface Debt {
  id: string
  student: string
  title: string
  kind: string
  period: string
  campaign: string
  cents: number
  date: string
  legacy: boolean
  due?: string
  cancelled?: boolean
  sanctionResolution?: 'waived' | 'refunded' | null
}
export interface Entry {
  proof?: string
  id: string
  action: string
  actor: string
  at: string
  student: string
  debt: string
  cents: number
  note: string
  ref: string
  parent: string
  period: string
  target: string
  parts: { debt: string; cents: number }[]
}
export interface Book {
  people: Person[]
  debts: Debt[]
  log: Entry[]
  open: string[]
  periods: string[]
  enrolled: { student: string; period: string }[]
  attendanceHolds?: { student: string; period: string }[]
  revision: string
}
export type Command = Partial<
  Pick<Entry, 'student' | 'debt' | 'cents' | 'note' | 'ref' | 'parent' | 'period' | 'target' | 'proof'>
> & { action: string }
export const financeRoles = ['Treasurer', 'Deputy Treasurer', 'Auditor', 'Deputy Auditor']
export const finance = (p: Person) => p.roles.some((r) => financeRoles.includes(r))
export const representative = (p: Person) => p.roles.some((r) => r.endsWith('Representative'))
export const reporting = (p: Person) =>
  p.admin || finance(p) || p.roles.some((r) => ['President', 'Vice President'].includes(r))
function hasGrant(book: Book, target: string, action: 'desk' | 'grant', campaign?: string) {
  for (let i = book.log.length - 1; i >= 0; i--) {
    const entry = book.log[i]
    if (
      entry &&
      entry.action === action &&
      entry.target === target &&
      (action === 'desk' || entry.debt === campaign)
    ) {
      return entry.note === 'grant'
    }
  }
  return false
}
export const child = (b: Book, id: string, ...actions: string[]) =>
  b.log.find((e) => e.parent === id && actions.includes(e.action))
export const pending = (b: Book, e: Entry) =>
  ['collect', 'gcash'].includes(e.action) && !child(b, e.id, 'confirm', 'reject')
export const isPayment = (e: Entry) => ['cash', 'confirm', 'import'].includes(e.action)
export const approved = (b: Book, e: Entry) => !!child(b, e.id, 'approve')
export const openCase = (b: Book, e: Entry) =>
  ['appeal', 'exempt', 'dispute', 'reverse', 'refund'].includes(e.action) &&
  !child(b, e.id, 'approve', 'deny')
export const releaseRole = (b: Book, p: Person) => hasGrant(b, p.id, 'desk')
export const sum = (values: number[]) => values.reduce((a, v) => a + v, 0)
export function rows(b: Book, student: string) {
  const log = b.log.filter((e) => e.student === student)
  return b.debts
    .filter((d) => d.student === student)
    .map((d) => {
      let paid = d.legacy ? d.cents : 0,
        held = 0,
        waived = 0
      for (const e of log) {
        const amount = e.parts.find((p) => p.debt === d.id)?.cents ?? 0
        if (isPayment(e)) {
          paid += amount
        }
        if (['reverse', 'refund'].includes(e.action) && approved(b, e)) {
          paid -= amount
        }
        if (pending(b, e)) {
          held += amount
        }
        if (e.debt === d.id && ['exempt', 'appeal'].includes(e.action) && approved(b, e)) {
          waived += e.cents
        }
      }
      if (d.sanctionResolution === 'waived') { waived = d.cents }
      if (d.sanctionResolution === 'refunded') { paid = 0 }
      const due = d.cancelled ? 0 : Math.max(0, d.cents - paid - waived)
      const blocked = log.some((e) => e.debt === d.id && openCase(b, e))
      return { ...d, paid, held, waived, dueCents: due, available: blocked ? 0 : Math.max(0, due - held) }
    })
    .sort((a, z) => a.date.localeCompare(z.date))
}
export function standing(b: Book, student: string, period: string) {
  const items = rows(b, student).filter((d) => d.kind !== 'voluntary')
  const balance = sum(items.map((d) => d.dueCents))
  const released = b.log.some((e) => e.student === student && e.period === period && e.action === 'release')
  const review = b.log.some((e) => e.student === student && (openCase(b, e) || pending(b, e)))
  const attendanceHold = b.attendanceHolds?.some((h) => h.student === student && h.period === period) ?? false
  const eligible =
    b.enrolled.some((n) => n.student === student && n.period === period) &&
    b.open.includes(period) &&
    !balance &&
    !review &&
    !attendanceHold
  return { eligible, released, review, attendanceHold, balance }
}
export function assigned(b: Book, p: Person, d: Debt) {
  const student = b.people.find((u) => u.id === d.student)
  return (
    !!student &&
    d.kind !== 'sanction' &&
    d.student !== p.id &&
    ((p.roles.includes('Class Representative') &&
      !!p.section &&
      student.section === p.section &&
      student.year === p.year) ||
      (p.roles.includes('Year Representative') && !!p.year && student.year === p.year)) &&
    hasGrant(b, p.id, 'grant', d.campaign)
  )
}
export function cashHeld(b: Book, who: string) {
  let n = 0
  for (const e of b.log) {
    if (e.action === 'cash' && who === e.actor) {
      n += e.cents
    }
    if (e.action === 'confirm' && (e.ref ? 'GCash' : e.actor) === who) {
      n += e.cents
    }
    if (e.action === 'accept') {
      const from = b.log.find((t) => t.id === e.parent)?.actor
      if (who === from) {
        n -= e.cents
      }
      if (who === e.actor) {
        n += e.cents
      }
    }
    if (['refund', 'reverse'].includes(e.action) && approved(b, e) && who === e.target) {
      n -= e.cents
    }
  }
  return n
}
function check(value: unknown, reason = 'Not permitted for this account.'): asserts value {
  if (!value) {
    throw new Error(reason)
  }
}
export function post(b: Book, actor: string, cmd: Command, id: string, at: string) {
  const p = b.people.find((u) => u.id === actor)
  check(p)
  const { action, student = '', debt = '', cents = 0, target = '', parent = '', period = '' } = cmd
  const note = (cmd.note ?? '').trim(),
    ref = (cmd.ref ?? '').trim().toUpperCase()
  check(
    [action, student, debt, target, parent, period, note, ref].every(
      (v) => typeof v === 'string' && v.length <= 500,
    ) &&
      Number.isSafeInteger(cents) &&
      cents >= 0 &&
      cents <= 2_147_483_647,
    'Invalid transaction fields.',
  )
  check(!b.log.some((e) => e.id === id), 'Duplicate request.')
  const f = finance(p),
    source = b.log.find((e) => e.id === parent),
    recipient = b.people.find((u) => u.id === target)
  const e: Entry = {
    id,
    actor,
    action,
    at,
    student: '',
    debt: '',
    target: '',
    parent: '',
    period: '',
    note: '',
    ref: '',
    cents: 0,
    parts: [],
  }
  const d = b.debts.find((x) => x.id === debt && x.student === student)
  if (cmd.proof) {
    check(
      ['gcash', 'appeal', 'dispute', 'exempt'].includes(action) &&
        typeof cmd.proof === 'string' &&
        cmd.proof.length < 185000 &&
        /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(cmd.proof),
      'Use a smaller payment screenshot.',
    )
    e.proof = cmd.proof
  }
  if (['cash', 'gcash', 'collect', 'import'].includes(action)) {
    check(cents > 0, 'Enter a positive payment.')
    if (action === 'gcash') {
      check(
        student === actor && /^[A-Z0-9-]{5,40}$/.test(ref) && note && e.proof,
        'Enter the GCash reference, screenshot and transfer date/time.',
      )
    } else {
      check(student !== actor && (action === 'collect' ? d && assigned(b, p, d) : f))
    }
    if (action === 'import' || action === 'gcash') {
      check(
        ref && !b.log.some((x) => x.ref === ref && ['import', 'gcash'].includes(x.action)),
        'Reference missing or already used.',
      )
      e.ref = ref
    }
    let remaining = cents
    for (const r of rows(b, student)) {
      if ((debt && debt !== r.id) || (!debt && r.kind === 'voluntary')) {
        continue
      }
      const n = Math.min(remaining, r.available)
      if (n > 0) {
        e.parts.push({ debt: r.id, cents: n })
        remaining -= n
      }
    }
    check(!remaining, 'Amount exceeds the available balance or is already pending.')
    Object.assign(e, { student, debt, cents, note, period: d?.period ?? '' })
  } else if (action === 'submit') {
    check(
      source &&
        source.actor === actor &&
        source.action === 'collect' &&
        pending(b, source) &&
        !child(b, parent, 'submit') &&
        ref,
    )
    Object.assign(e, { student: source.student, parent, ref, cents: source.cents })
  } else if (action === 'confirm' || action === 'reject') {
    check(
      f &&
        source &&
        source.student !== actor &&
        pending(b, source) &&
        (source.action === 'gcash' || child(b, parent, 'submit')),
      'Verify a submitted payment from another student.',
    )
    check(action === 'confirm' || note, 'Explain why the payment was rejected.')
    check(
      action === 'reject' ||
        source.parts.every((part) => b.debts.some((x) => x.id === part.debt && !x.cancelled)),
      'Resolve cancelled charges before confirming.',
    )
    Object.assign(e, {
      student: source.student,
      parent,
      ref: source.ref,
      cents: source.cents,
      parts: source.parts,
      note,
      period: source.period,
    })
  } else if (['exempt', 'appeal', 'dispute'].includes(action)) {
    const row = rows(b, student).find((x) => x.id === debt)
    check(
      actor === student &&
        row &&
        row.kind !== 'voluntary' &&
        note &&
        row.available >= cents &&
        cents > 0 &&
        (action !== 'appeal' || row.kind === 'sanction'),
      'Choose an outstanding item and explain your request.',
    )
    Object.assign(e, { student, debt, cents, note, period: row.period })
  } else if (['refund', 'reverse'].includes(action)) {
    check(
      f &&
        source &&
        source.student !== actor &&
        isPayment(source) &&
        source.action !== 'import' &&
        note &&
        !b.log.some(
          (x) => x.parent === parent && ['reverse', 'refund'].includes(x.action) && !child(b, x.id, 'deny'),
        ),
      'Choose a confirmed payment with no prior adjustment and give a reason.',
    )
    Object.assign(e, {
      parent,
      note,
      cents: source.cents,
      student: source.student,
      parts: source.parts,
      target: source.ref ? 'GCash' : source.actor,
    })
  } else if (action === 'review') {
    check(
      p.admin &&
        source?.action === 'appeal' &&
        source.student !== actor &&
        openCase(b, source) &&
        !child(b, parent, 'review') &&
        note,
    )
    Object.assign(e, { parent, note, student: source.student })
  } else if (action === 'endorse' || action === 'approve' || action === 'deny') {
    check(f && source && source.student !== actor && openCase(b, source) && note)
    const first = child(b, parent, 'endorse')
    if (action !== 'deny') {
      check(source.action !== 'appeal' || child(b, parent, 'review'), 'Attendance review required.')
      check(
        action === 'endorse' ? !first : first && first.actor !== actor,
        'Two different finance officers are required.',
      )
      if (source.action === 'reverse' || source.action === 'refund') {
        check(source.actor !== actor || action === 'endorse', 'A second officer must approve.')
      }
    }
    Object.assign(e, { parent, note, student: source.student })
  } else if (action === 'ack') {
    check(
      source?.action === 'refund' &&
        source.student === actor &&
        approved(b, source) &&
        !child(b, parent, 'ack'),
    )
    Object.assign(e, { parent, student: actor })
  } else if (action === 'desk' || action === 'grant') {
    check(recipient && ['grant', 'revoke'].includes(note))
    check(
      action === 'desk'
        ? p.admin && target !== actor
        : f && representative(recipient) && b.debts.some((r) => r.campaign === debt && r.kind !== 'sanction'),
    )
    Object.assign(e, { target, note, debt: action === 'grant' ? debt : '' })
  } else if (action === 'release') {
    const s = standing(b, student, period)
    check(
      releaseRole(b, p) && actor !== student && s.eligible && !s.released,
      'Verify clearance and prior release first.',
    )
    Object.assign(e, { student, period })
  } else if (action === 'transfer') {
    const reserved = sum(
      b.log.map((x) =>
        x.actor === actor && x.action === 'transfer' && !child(b, x.id, 'accept') ? x.cents : 0,
      ),
    )
    check(
      f &&
        recipient &&
        target !== actor &&
        finance(recipient) &&
        cents > 0 &&
        cents <= cashHeld(b, actor) - reserved,
      'Check your uncommitted cash and the recipient.',
    )
    Object.assign(e, { target, cents, note })
  } else if (action === 'accept') {
    check(
      f &&
        source?.action === 'transfer' &&
        source.target === actor &&
        !child(b, parent, 'accept') &&
        cashHeld(b, source.actor) >= source.cents,
    )
    Object.assign(e, { parent, cents: source.cents })
  } else if (action === 'reconcile') {
    check(f && (target === actor || target === 'GCash'))
    const variance = cents - cashHeld(b, target)
    check(!variance || note, 'Explain the discrepancy.')
    Object.assign(e, { target, cents, note: `Variance ${variance / 100} PHP. ${note}` })
  } else if (action === 'evidence') {
    check(source?.proof && (source.student === actor || f || (p.admin && source.action === 'appeal')))
    e.parent = parent
  } else if (action === 'publish') {
    check(f)
    e.cents = cashHeld(b, 'GCash') + sum(b.people.map((u) => cashHeld(b, u.id)))
  } else if (action === 'close' || action === 'sign') {
    check(b.open.includes(period) && !b.log.some((x) => x.period === period && x.action === 'sign'))
    check(
      !b.log.some(
        (x) => pending(b, x) || openCase(b, x) || (x.action === 'transfer' && !child(b, x.id, 'accept')),
      ) && !(b.attendanceHolds?.some((h) => h.period === period) ?? false),
      'Resolve pending items before closing.',
    )
    if (action === 'close') {
      check(p.roles.includes('Treasurer') && note)
    } else {
      check(
        p.roles.includes('Auditor') &&
          source?.action === 'close' &&
          source.period === period &&
          source.actor !== actor,
      )
      e.parent = parent
    }
    Object.assign(e, { period, note })
  } else {
    throw new Error('Unknown operation.')
  }
  b.log.push(e)
  return e
}

export function project(b: Book, actor: string) {
  const p = b.people.find((u) => u.id === actor)
  check(p)
  const full = reporting(p),
    desk = releaseRole(b, p)
  const isFinance = finance(p)
  const viewed = b.log[b.log.length - 1]
  const accounts = b.people.flatMap((u) => {
    const own = u.id === actor
    const items = rows(b, u.id).filter((r) => full || own || assigned(b, p, r))
    if (!full && !desk && !own && !items.length) {
      return []
    }
    const clearance = b.periods.map((period) => {
      const s = standing(b, u.id, period)
      return {
        period,
        eligible: (full || desk || own) && s.eligible,
        attendanceHold: (full || desk || own) && s.attendanceHold,
        released: (full || desk || own) && s.released,
      }
    })
    return [
      {
        person: { ...u, roles: full || own ? u.roles : [], admin: own && u.admin },
        items,
        clearance,
        held: full ? cashHeld(b, u.id) : 0,
      },
    ]
  })
  const sanctions = new Set(b.debts.filter(d => d.kind === 'sanction').map(d => d.id))
  const privateEntries = new Set(b.log.filter(e =>
    ['cash','reverse','refund'].includes(e.action) && e.parts.some(part => sanctions.has(part.debt))
  ).map(e => e.id))
  const history = b.log.flatMap((e) => {
    if (!full && e.actor !== actor && e.student !== actor && e.target !== actor && e.action !== 'publish') {
      return []
    }
    const proofAllowed = isFinance || e.student === actor || (p.admin && e.action === 'appeal')
    const privateNote = privateEntries.has(e.id) || privateEntries.has(e.parent)
    const detail = e.actor === actor || (proofAllowed && (!privateNote || (isFinance && e.student !== actor)))
    return [
      {
        ...e,
        hasProof: proofAllowed && !!e.proof,
        proof:
          proofAllowed && viewed?.action === 'evidence' && viewed.actor === actor && viewed.parent === e.id
            ? e.proof
            : undefined,
        note: detail ? e.note : '',
        ref: detail ? e.ref : '',
        pending: pending(b, e),
        submitted: !!child(b, e.id, 'submit'),
        unresolved: openCase(b, e),
        reviewed: !!child(b, e.id, 'review'),
        endorsed: !!child(b, e.id, 'endorse'),
        endorsedBy: isFinance ? (child(b, e.id, 'endorse')?.actor ?? '') : '',
        approved: approved(b, e),
        acked: !!child(b, e.id, 'ack'),
        adjusted:
          isPayment(e) &&
          b.log.some(
            (x) =>
              x.parent === e.id &&
              ['reverse', 'refund'].includes(x.action) &&
              !child(b, x.id, 'deny'),
          ),
        accepted: !!child(b, e.id, 'accept'),
      },
    ]
  })
  return {
    p,
    accounts,
    history,
    desk,
    periods: b.periods,
    open: b.open,
    revision: b.revision,
    gcash: full ? cashHeld(b, 'GCash') : 0,
  }
}
export type View = ReturnType<typeof project>
