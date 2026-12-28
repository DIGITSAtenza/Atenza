export type EventLifecycleStatus = 'upcoming' | 'active' | 'completed' | 'cancelled'

export function isUpcomingEvent(event: { event_date: string; status: string | null }, today: string): boolean {
  const status = event.status ?? 'upcoming'
  return event.event_date >= today && (status === 'upcoming' || status === 'active')
}

export function actionsFor(event: { event_date: string; status: string | null }, today: string): EventLifecycleStatus[] {
  switch (event.status ?? 'upcoming') {
    case 'upcoming':
      return event.event_date === today ? ['active', 'completed', 'cancelled'] : ['completed', 'cancelled']
    case 'active':
      return ['completed', 'cancelled']
    case 'completed':
    case 'cancelled':
      return ['upcoming']
    default:
      return []
  }
}
