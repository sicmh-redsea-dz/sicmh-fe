/** API timestamps are instants; calendar dates and form values use local time. */
export function toAppointmentLocalInput(value: string): string {
  if (!value) return ''
  const date = new Date(value.replace(' ', 'T'))
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function toAppointmentInstant(value: string): string {
  return value ? new Date(value.replace(' ', 'T')).toISOString() : ''
}

export function appointmentDayRange(value: string): { start: string; end: string } {
  const start = new Date(`${value}T00:00:00`)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start: start.toISOString(), end: end.toISOString() }
}
