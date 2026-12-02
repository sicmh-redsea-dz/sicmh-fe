/** Additive template revision: existing field codes and answers remain intact. */
export const obstetricUltrasoundFields = [
  { code: 'arteria_uterina', label: 'Arteria uterina' },
  { code: 'arteria_umbilical', label: 'Arteria umbilical' },
  { code: 'arteria_cerebral_media', label: 'Arteria cerebral media' },
  { code: 'indice_cerebro_placentario', label: 'Índice cerebro placentario' },
  { code: 'longitud_cervical', label: 'Longitud cervical (mm)' },
  { code: 'ubicacion_placentaria', label: 'Ubicación placentaria' },
  { code: 'cantidad_liquido_amniotico', label: 'Cantidad de líquido amniótico' },
]
type Definition = { code: string; sections: readonly { code: string; name: string; fields: readonly { code: string; label: string }[] }[] }
export function upgradeSpecialty<T extends Definition>(definition: T): T {
  if (definition.code !== 'ginecologia_y_obstetricia') return definition
  const sections = definition.sections.map(section => section.code === 'embarazo_actual_si_aplica'
    && !section.fields.some(field => field.code === 'embarazo_aplicable')
    ? { ...section, fields: [{ code: 'embarazo_aplicable', label: 'Embarazo aplicable' }, ...section.fields] } : section)
  const existing = new Set(sections.flatMap(section => section.fields.map(field => field.code)))
  const missing = obstetricUltrasoundFields.filter(field => !existing.has(field.code))
  if (missing.length) {
    const index = sections.findIndex(section => section.code === 'ultrasonido_obstetrico')
    if (index >= 0) sections[index] = { ...sections[index], fields: [...sections[index].fields, ...missing] }
    else sections.push({ code: 'ultrasonido_obstetrico', name: 'Ultrasonido obstétrico y Doppler', fields: missing })
  }
  return { ...definition, sections } as T
}
