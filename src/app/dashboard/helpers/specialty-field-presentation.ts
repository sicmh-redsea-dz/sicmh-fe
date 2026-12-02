export type SpecialtyInputType = 'number' | 'date' | 'text' | 'textarea' | 'checkbox'
export interface FieldPresentation { type: SpecialtyInputType; size: 'compact' | 'medium' | 'wide'; step?: string }
const counts = new Set(['edad_de_menarquia', 'duracion_del_ciclo', 'numero_de_gestaciones', 'partos_vaginales', 'cesareas', 'perdidas_gestacionales', 'hijos_vivos', 'numero_de_lesiones', 'escala_glasgow_si_aplica', 'escala_nihss_si_aplica'])
const measurements = new Set(['edad_gestacional_al_nacer', 'peso_al_nacer', 'perimetro_cefalico_segun_edad', 'frecuencia_cardiaca_fetal', 'altura_uterina', 'fraccion_de_eyeccion_si_aplica', 'presion_intraocular_ojo_derecho', 'presion_intraocular_ojo_izquierdo', 'indice_cerebro_placentario', 'longitud_cervical'])
const dates = new Set(['fecha_de_ultima_menstruacion', 'fecha_probable_de_parto', 'fecha_de_lesion', 'fecha_de_aparicion'])
const shortText = new Set(['regularidad_del_ciclo', 'metodo_anticonceptivo', 'tipo_de_parto', 'tipo_de_alimentacion', 'estado_de_vacunacion', 'ritmo_cardiaco', 'clase_funcional_nyha_si_aplica', 'region_anatomica_afectada', 'lado_afectado', 'localizacion', 'distribucion', 'tipo_de_lesion', 'color', 'tamano', 'edad_gestacional', 'agudeza_visual_ojo_derecho', 'agudeza_visual_ojo_izquierdo', 'refraccion_ojo_derecho', 'refraccion_ojo_izquierdo', 'arteria_uterina', 'arteria_umbilical', 'arteria_cerebral_media', 'ubicacion_placentaria', 'cantidad_liquido_amniotico', 'intensidad_del_dolor'])
export function specialtyPresentation(code: string): FieldPresentation {
  if (code === 'embarazo_aplicable') return { type: 'checkbox', size: 'compact' }
  if (counts.has(code)) return { type: 'number', size: 'compact', step: '1' }
  if (measurements.has(code)) return { type: 'number', size: 'compact', step: 'any' }
  if (dates.has(code)) return { type: 'date', size: 'medium' }
  if (shortText.has(code)) return { type: 'text', size: 'medium' }
  return { type: 'textarea', size: 'wide' }
}
