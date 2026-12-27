import { sampleBook } from '../lib/financeSample'

export const roles = [
  'Student',
  'Class Representative',
  'Year Representative',
  'Secretary',
  'Treasurer',
  'Auditor',
  'President',
  'Administrator',
  'Super Administrator',
]
export const term = '2026 first'
export const student = '9999001'
export function fixtures() {
  const book = sampleBook()
  book.people.push(
    {
      id: '9999010',
      name: 'Carlo Uy',
      year: '2nd Year',
      section: 'BSIT 2B',
      roles: ['Year Representative'],
      admin: false,
    },
    {
      id: '9999011',
      name: 'Lia Gomez',
      year: '3rd Year',
      section: 'BSIT 3A',
      roles: ['President'],
      admin: false,
    },
    {
      id: '9999012',
      name: 'Max Lee',
      year: '',
      section: 'Platform',
      roles: ['Super Administrator'],
      admin: false,
    },
  )
  for (const campaign of ['C1', 'C2']) {
    const grant = book.log.find((e) => e.debt === campaign)
    if (grant) {
      book.log.push({ ...grant, id: `year-${campaign}`, target: '9999010' })
    }
  }
  return book
}
export const events = [
  {
    day: '18',
    date: 'January 18–22',
    title: 'IT Week 2027',
    time: '8:00 AM',
    where: 'University Gymnasium',
    description:
      'Start the week with the opening ceremony, then join the coding challenge, design sprint and student project showcase.',
  },
  {
    day: '23',
    date: 'January 23',
    title: 'UI/UX workshop',
    time: '1:00 PM',
    where: 'Computer Lab 2',
    description: 'Bring a laptop and a project idea. We’ll turn a sketch into a working prototype together.',
  },
  {
    day: '29',
    date: 'January 29',
    title: 'General assembly',
    time: '9:00 AM',
    where: 'LNU Auditorium',
    description:
      'Meet the officers and review the semester calendar. Have your digital ID ready for attendance.',
  },
]
export const notices = [
  {
    title: 'IT Week 2027',
    text: 'Five days of code, design and friendly competition. Join us for the opening ceremony on January 18!',
    event: 0,
    when: '2 hours ago',
    likes: 128,
  },
  {
    title: 'Semester clearance schedule',
    text: 'The clearance desk opens on January 25 at the DIGITS office. Check your payment status before visiting.',
    event: -1,
    when: '5 hours ago',
    likes: 42,
  },
  {
    title: 'UI/UX workshop',
    text: 'Learn how to turn a rough sketch into an interactive prototype. Bring your laptop to Computer Lab 2.',
    event: 1,
    when: 'Yesterday',
    likes: 37,
  },
]
export type Notice = (typeof notices)[number]
const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
export const displayMoney = (amount: number) => pesos.format(amount)
