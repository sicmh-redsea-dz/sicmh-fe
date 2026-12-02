export const GYNECOLOGY = 'ginecologia_y_obstetricia'
export const PREGNANCY = 'embarazo_aplicable'
export const LMP = 'fecha_de_ultima_menstruacion'
export const DUE_DATE = 'fecha_probable_de_parto'

/** Calendar-only arithmetic avoids browser timezone and DST shifts. */
export function estimatedDueDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(value + 'T00:00:00.000Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null
  date.setUTCDate(date.getUTCDate() + 280)
  return date.toISOString().slice(0, 10)
}
