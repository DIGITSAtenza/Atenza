import { post } from '../../../shared/ledger'
import type { Book } from '../../../shared/ledger'

export function sampleBook(): Book {
  const period = '2026 first'
  const people = [
    'Ana Santos',
    'Luis Cruz',
    'Mia Reyes',
    'Leo Garcia',
    'Isa Ramos',
    'Jo Diaz',
    'Kai Lim',
    'Nico Tan',
    'Eli Flores',
  ].map((name, i) => {
    const role = [
      '',
      '',
      'Class Representative',
      'Treasurer',
      'Auditor',
      'Secretary',
      '',
      'Deputy Treasurer',
      'Deputy Auditor',
    ][i]
    return {
      id: `999900${i + 1}`,
      name,
      year: '2nd Year',
      section: 'BSIT 2A',
      roles: role ? [role] : [],
      admin: i === 6,
    }
  })
  const debts = people.slice(0, 2).flatMap((person, i) =>
    ['membership', 'required', 'sanction', 'voluntary'].map((kind, j) => ({
      student: person.id,
      period,
      kind,
      id: `D${i + 1}${j + 1}`,
      campaign: `C${j + 1}`,
      date: `2026-10-0${j + 1}`,
      title: ['Membership', 'IT Week', 'Orientation absence', 'Outreach'][j],
      legacy: i === 1 && j === 2,
      cents: j === 1 ? 10_000 : 5000,
    })),
  )
  const book: Book = {
    people,
    periods: [period],
    open: [period],
    enrolled: people.slice(0, 2).map((u) => ({ student: u.id, period })),
    debts,
    log: [],
    revision: 'demo',
  }
  for (const debt of ['C1', 'C2']) {
    post(
      book,
      '9999004',
      { action: 'grant', target: '9999003', debt, note: 'grant' },
      debt,
      new Date().toISOString(),
    )
  }
  post(
    book,
    '9999007',
    { action: 'desk', target: '9999006', note: 'grant' },
    'desk',
    new Date().toISOString(),
  )
  return book
}
