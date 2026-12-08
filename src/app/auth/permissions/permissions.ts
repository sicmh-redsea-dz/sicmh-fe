export type Permission =
  | 'dashboard.view'
  | 'patients.read'
  | 'patients.create'
  | 'patients.update'
  | 'patients.delete'
  | 'visits.read'
  | 'visits.create'
  | 'visits.update'
  | 'visits.delete'
  | 'visits.outpatient.drafts'
  | 'visits.inventory.manage'
  | 'inventory.read'
  | 'inventory.main.read'
  | 'inventory.outpatient.read'
  | 'inventory.emergency.read'
  | 'inventory.operating_room.read'
  | 'inventory.hospitalization.read'
  | 'inventory.create'
  | 'inventory.update'
  | 'inventory.delete'
  | 'inventory.transfer'
  | 'invoice.read'
  | 'invoice.create'
  | 'invoice.update'
  | 'invoice.delete'
  | 'schedule.read'
  | 'schedule.create'
  | 'schedule.update'
  | 'schedule.delete'
  | 'attachments.read'
  | 'attachments.create'
  | 'attachments.delete'
  | 'visits.outpatient.create'
  | 'visits.outpatient.read'
  | 'visits.outpatient.update'
  | 'visits.emergency.create'
  | 'visits.emergency.read'
  | 'visits.emergency.update'
  | 'visits.operating_room.create'
  | 'visits.operating_room.read'
  | 'visits.operating_room.update'
  | 'visits.hospitalization.create'
  | 'visits.hospitalization.read'
  | 'visits.hospitalization.update'
  | 'settings.profile.read'
  | 'settings.profile.update'
  | 'settings.staff.read'
  | 'settings.staff.update'
  | 'settings.permissions.read'
  | 'settings.permissions.update'
  | 'settings.company.read'
  | 'settings.company.update'
  | 'settings.permissions.manage'

export type RoleKey = 'admin' | 'doctor' | 'enfermera' | 'recepcionista' | 'asistente'

export const ALL_PERMISSIONS: Permission[] = [
  'dashboard.view',
  'patients.read',
  'patients.create',
  'patients.update',
  'patients.delete',
  'visits.read',
  'visits.create',
  'visits.update',
  'visits.delete',
  'visits.outpatient.drafts',
  'visits.inventory.manage',
  'inventory.read',
  'inventory.main.read',
  'inventory.outpatient.read',
  'inventory.emergency.read',
  'inventory.operating_room.read',
  'inventory.hospitalization.read',
  'inventory.create',
  'inventory.update',
  'inventory.delete',
  'inventory.transfer',
  'invoice.read',
  'invoice.create',
  'invoice.update',
  'invoice.delete',
  'schedule.read',
  'schedule.create',
  'schedule.update',
  'schedule.delete',
  'attachments.read',
  'attachments.create',
  'attachments.delete',
  'visits.outpatient.create',
  'visits.outpatient.read',
  'visits.outpatient.update',
  'visits.emergency.create',
  'visits.emergency.read',
  'visits.emergency.update',
  'visits.operating_room.create',
  'visits.operating_room.read',
  'visits.operating_room.update',
  'visits.hospitalization.create',
  'visits.hospitalization.read',
  'visits.hospitalization.update',
  'settings.profile.read',
  'settings.profile.update',
  'settings.staff.read',
  'settings.staff.update',
  'settings.permissions.read',
  'settings.permissions.update',
  'settings.company.read',
  'settings.company.update',
  'settings.permissions.manage'
]

export const CLINICAL_READ_PERMISSIONS: Permission[] = [
  'visits.outpatient.read',
  'visits.emergency.read',
  'visits.operating_room.read',
  'visits.hospitalization.read'
]

export const CLINICAL_UPDATE_PERMISSIONS: Permission[] = [
  'visits.outpatient.update',
  'visits.emergency.update',
  'visits.operating_room.update',
  'visits.hospitalization.update'
]

export const FEATURE_GATED_PERMISSIONS: Permission[] = []

// Recovery drafts are explicitly opt-in, including for administrators.
const DEFAULT_ADMIN_PERMISSIONS: Permission[] = ALL_PERMISSIONS.filter(key => key !== 'visits.outpatient.drafts')

const normalize = (value: string): string => {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

const ROLE_ALIASES: Record<RoleKey, string[]> = {
  admin: ['admin', 'administrador', 'administrator'],
  doctor: ['doctor', 'medico', 'medic'],
  enfermera: ['enfermera', 'nurse'],
  recepcionista: ['recepcionista', 'receptionist'],
  asistente: ['asistente', 'assistant', 'attendant']
}

const VISIT_SCOPE_BY_ORIGIN = {
  visits: 'outpatient',
  emergency: 'emergency',
  hospitalization: 'hospitalization',
  oroom: 'operating_room',
  'o-room': 'operating_room'
} as const

type VisitScope = typeof VISIT_SCOPE_BY_ORIGIN[keyof typeof VISIT_SCOPE_BY_ORIGIN]
type ClinicalAction = 'read' | 'create' | 'update'

export const ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  admin: DEFAULT_ADMIN_PERMISSIONS,
  doctor: [
    'dashboard.view',
    'settings.profile.read',
    'settings.profile.update',
    'patients.read',
    'patients.create',
    'patients.update',
    'patients.delete',
    'schedule.read',
    'schedule.create',
    'schedule.update',
    'schedule.delete',
    'invoice.read',
    'invoice.create',
    'invoice.update',
    'invoice.delete',
    'visits.read',
    'visits.create',
    'visits.update',
    'visits.delete',
    'visits.outpatient.read',
    'visits.outpatient.create',
    'visits.outpatient.update',
    'visits.inventory.manage',
    'inventory.read',
    'inventory.main.read',
    'inventory.outpatient.read',
    'inventory.create',
    'inventory.update',
    'inventory.delete',
    'inventory.transfer',
    'attachments.read',
    'attachments.create',
    'attachments.delete',
  ],
  enfermera: [
    'dashboard.view',
    'settings.profile.read',
    'settings.profile.update',
    'patients.read',
    'patients.create',
    'patients.update',
    'visits.read',
    'visits.create',
    'visits.update',
    'visits.outpatient.read',
    'visits.outpatient.create',
    'visits.outpatient.update',
    'visits.inventory.manage',
    'inventory.read',
    'inventory.main.read',
    'inventory.outpatient.read',
    'attachments.read',
    'attachments.create',
  ],
  recepcionista: [
    'dashboard.view',
    'settings.profile.read',
    'settings.profile.update',
    'patients.read',
    'patients.create',
    'patients.update',
    'invoice.read',
    'invoice.create',
    'invoice.update',
    'schedule.read',
    'schedule.create',
    'schedule.update',
    'schedule.delete',
    'attachments.read',
  ],
  asistente: [
    'dashboard.view',
    'settings.profile.read',
    'settings.profile.update',
    'schedule.read',
    'visits.read',
    'visits.outpatient.read',
    'invoice.read',
    'attachments.read',
  ],
}

export const normalizeRoleName = (role: string | null | undefined): RoleKey | null => {
  if (!role) return null
  const normalized = normalize(role)

  const entries = Object.entries(ROLE_ALIASES) as Array<[RoleKey, string[]]>
  for (const [roleKey, aliases] of entries) {
    if (aliases.includes(normalized)) return roleKey
  }

  if (normalized.includes('admin')) return 'admin'
  if (normalized.includes('doctor') || normalized.includes('medic')) return 'doctor'
  if (normalized.includes('enfermer') || normalized.includes('nurse')) return 'enfermera'
  if (normalized.includes('recep')) return 'recepcionista'
  if (normalized.includes('asisten') || normalized.includes('attendant')) return 'asistente'

  return null
}

export const getPermissionsForRoles = (roles?: string[] | null): Set<Permission> => {
  const permissions = new Set<Permission>()
  if (!roles || roles.length === 0) return permissions

  const roleList = Array.isArray(roles)
    ? roles
    : [String(roles)]

  const normalizedRoles = roleList
    .flatMap((role) => String(role).split(/[|,]/))
    .map((role) => role.trim())
    .filter(Boolean)

  normalizedRoles.forEach((role) => {
    const normalizedRole = normalizeRoleName(role)
    if (!normalizedRole) return

    ROLE_PERMISSIONS[normalizedRole].forEach((permission) => {
      permissions.add(permission)
    })
  })

  return permissions
}

export const getClinicalPermissionForOrigin = (
  origin: string | null | undefined,
  action: ClinicalAction
): Permission | null => {
  const normalized = origin?.trim().toLowerCase()
  if (!normalized) return null
  const scope = VISIT_SCOPE_BY_ORIGIN[normalized as keyof typeof VISIT_SCOPE_BY_ORIGIN] as VisitScope | undefined
  if (!scope) return null
  return `visits.${scope}.${action}` as Permission
}
