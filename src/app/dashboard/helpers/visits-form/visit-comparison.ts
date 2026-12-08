export interface VisitComparisonRow { path: string; label: string; local: string; saved: string }
export function compareVisit(form: any, latest: any, specialty: any = null, answers: any = {}, names: any = {}): VisitComparisonRow[] {
  const fields = [
    ['notes', 'notes', 'Notas'], ['diagnosis', 'diagnosis', 'Diagnóstico'], ['treatment', 'treatment', 'Tratamiento'],
    ['date', 'lastVisitDate', 'Fecha'], ['pressure', 'bloodPressure', 'Presión arterial'], ['weight', 'weight', 'Peso'],
    ['height', 'height', 'Altura'], ['temperature', 'temperature', 'Temperatura'], ['oxygenation', 'oxygenSaturation', 'Oxigenación'],
    ['glucometry', 'glucoseLevel', 'Glucometría'], ['BMI', 'BMI', 'IMC'], ['fatPercentage', 'bodyFatPercentage', 'Porcentaje de grasa'],
    ['visceralFat', 'visceralFat', 'Grasa visceral'], ['ageAccordingToWeight', 'ageBasedOnWeight', 'Edad según peso'],
    ['familyHst', 'familyHst', 'Antecedentes familiares'], ['backgroundHst', 'backgroundHst', 'Hábitos'],
    ['pathologicalHst', 'pathologicalHst', 'Antecedentes patológicos'], ['surgicalHst', 'surgicalHst', 'Antecedentes quirúrgicos'],
  ]
  const rows: VisitComparisonRow[] = fields.map(([path, key, label]) => ({ path, label,
    local: String(form[path] ?? ''), saved: String(latest[key] ?? '') }))
  for (const [path, key, label, name] of [['patient', 'patientId', 'Paciente', 'patientName'], ['doctor', 'staffId', 'Médico', 'docName']]) {
    if (form[path] !== latest[key]) rows.push({ path, label, local: names[path] ?? 'Selección pendiente', saved: latest[name] ?? '' })
  }
  const labels: Record<string, string> = {
    chiefComplaint: 'Motivo de consulta', currentIllness: 'Enfermedad actual', physicalExam: 'Examen físico',
    allergies: 'Alergias', currentMeds: 'Medicamentos actuales', painScale: 'Escala de dolor', glasgow: 'Glasgow',
    followUpPlan: 'Plan de seguimiento', referrals: 'Referencias', triageLevel: 'Triaje', arrivalMode: 'Forma de llegada',
    disposition: 'Disposición', injuryMechanism: 'Mecanismo de lesión', preOpDiagnosis: 'Diagnóstico preoperatorio',
    postOpDiagnosis: 'Diagnóstico postoperatorio', procedure: 'Procedimiento', anesthesiaType: 'Anestesia',
    surgeryStart: 'Inicio de cirugía', surgeryEnd: 'Fin de cirugía', findings: 'Hallazgos', complications: 'Complicaciones',
    admissionDiagnosis: 'Diagnóstico de ingreso', admissionReason: 'Motivo de ingreso', service: 'Servicio', bed: 'Cama',
    evolutionSummary: 'Evolución', dischargePlan: 'Plan de alta', dischargeDate: 'Fecha de alta',
  }
  for (const group of ['standard', 'module']) {
    for (const [key, value] of Object.entries(form.expediente?.[group] ?? {})) rows.push({
      path: `expediente.${group}.${key}`, label: labels[key] ?? 'Campo clínico',
      local: String(value ?? ''), saved: String(latest.expediente?.[group]?.[key] ?? ''),
    })
  }
  if (specialty?.code === latest.specialty?.code) {
    for (const section of specialty.sections ?? []) for (const field of section.fields) rows.push({
      path: `specialty.values.${field.code}`, label: field.label,
      local: String(answers[field.code] ?? ''), saved: String(latest.specialty?.values?.[field.code] ?? ''),
    })
  }
  return rows.filter(row => {
    if (row.path === 'date') return row.local.split('T')[0] !== row.saved.split('T')[0]
    if (['expediente.module.surgeryStart', 'expediente.module.surgeryEnd'].includes(row.path)
        && row.local && row.saved) return new Date(row.local).getTime() !== new Date(row.saved).getTime()
    return row.local !== row.saved
  })
}
