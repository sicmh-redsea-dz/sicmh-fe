export interface SpecialtyField {
  code: string
  label: string
}

export interface SpecialtySection {
  code: string
  name: string
  fields: SpecialtyField[]
}

export interface MedicalSpecialty {
  code: string
  name: string
  sections: SpecialtySection[]
  isActive?: boolean
}

export interface SavedSpecialty extends MedicalSpecialty {
  values: Record<string, string>
}

export interface SpecialtyPayload {
  code: string
  values: Record<string, string | null>
}
