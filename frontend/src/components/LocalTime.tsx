const manila = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
})

export function LocalTime({ value }: { value: string }) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) { return <span>Time unavailable</span> }
  return <time dateTime={date.toISOString()}>{manila.format(date)} PHT</time>
}
