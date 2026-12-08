// Compare form values with the form originally loaded, not with a background response.
const clean = (value: any): any => {
  if (value == null || value === '') return ''
  if (Array.isArray(value)) return value.map(clean).sort((a, b) => String(a?.id ?? a).localeCompare(String(b?.id ?? b)))
  if (typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, clean(value[k])]))
  return String(value)
}
export const sameValue = (a: any, b: any) => JSON.stringify(clean(a)) === JSON.stringify(clean(b))
export function buildVisitPatch(payload: any, baselineState: string, revisions?: Record<string, string>) {
  // Old servers and old drafts keep their original whole-record conflict protection.
  if (!revisions || !baselineState) return payload
  let baseline: any
  try { baseline = JSON.parse(baselineState) } catch { return payload }
  if (!baseline?.form) return payload
  const patch: any = { origin: payload.origin }
  const expectedFields: Record<string, string> = { '@context': revisions['@context'] }
  const remember = (path: string) => { expectedFields[path] = revisions[path] ?? revisions['@empty'] }
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'origin' || key === 'specialty') continue
    if (key === 'expediente') {
      for (const group of ['standard', 'module']) {
        for (const [field, answer] of Object.entries((value as any)?.[group] ?? {})) {
          const comparable = ['surgeryStart', 'surgeryEnd'].includes(field)
            ? (value: any) => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : value
            : (value: any) => value
          if (sameValue(comparable(answer), comparable(baseline.form?.expediente?.[group]?.[field]))) continue
          patch.expediente ??= {}; patch.expediente[group] ??= {}; patch.expediente[group][field] = answer
          remember(`expediente.${group}.${field}`)
        }
      }
    } else {
      const comparison = key === 'stockItems'
        ? (items: any) => (items ?? []).map((item: any) => ({ id: item.id, qty: item.qty }))
        : key === 'date' ? (date: any) => String(date ?? '').split('T')[0] : (v: any) => v
      if (!sameValue(comparison(value), comparison(baseline.form?.[key]))) { patch[key] = value; remember(key) }
    }
  }
  if (payload.specialty === null) {
    // Removing a specialty retains the strict, whole-record protocol.
    return { ...patch, specialty: null }
  }
  if (payload.specialty) {
    const values: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(payload.specialty.values)) {
      if (!sameValue(value, baseline.specialtyValues?.[key])) { values[key] = value; remember(`specialty.values.${key}`) }
    }
    if (Object.keys(values).length || payload.specialty.code !== baseline.specialty) {
      patch.specialty = { code: payload.specialty.code, values }; remember('specialty.code')
    }
  }
  return { ...patch, expectedFields }
}
