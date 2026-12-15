export type VolunteerStatus =
  | 'administration'
  | 'basic_training'
  | 'phone_training'
  | 'personal_vehicle_training'
  | 'shifts_only'
  | 'active_volunteer'
  | 'temporarily_inactive'

export const DEFAULT_VOLUNTEER_STATUS: VolunteerStatus = 'active_volunteer'

export const VOLUNTEER_STATUS_LABELS: Record<VolunteerStatus, string> = {
  administration: 'מנהלה',
  basic_training: 'חניכה בסיסית',
  phone_training: 'חניכה טלפונית',
  personal_vehicle_training: 'חניכה ברכב פרטי',
  shifts_only: 'משמרות בלבד',
  active_volunteer: 'מתנדב פעיל',
  temporarily_inactive: 'לא פעיל זמנית',
}

export const VOLUNTEER_STATUS_OPTIONS: { value: VolunteerStatus; label: string }[] = [
  { value: 'administration', label: VOLUNTEER_STATUS_LABELS.administration },
  { value: 'basic_training', label: VOLUNTEER_STATUS_LABELS.basic_training },
  { value: 'phone_training', label: VOLUNTEER_STATUS_LABELS.phone_training },
  { value: 'personal_vehicle_training', label: VOLUNTEER_STATUS_LABELS.personal_vehicle_training },
  { value: 'shifts_only', label: VOLUNTEER_STATUS_LABELS.shifts_only },
  { value: 'active_volunteer', label: VOLUNTEER_STATUS_LABELS.active_volunteer },
]

/** Written only by the volunteer-system sync; an admin cannot pick them. */
const SYNC_ONLY_VOLUNTEER_STATUSES: VolunteerStatus[] = ['temporarily_inactive']

const VOLUNTEER_STATUS_VALUES = new Set<string>([
  ...VOLUNTEER_STATUS_OPTIONS.map((option) => option.value),
  ...SYNC_ONLY_VOLUNTEER_STATUSES,
])

/** The admin choices, plus the person's current status when only the sync can set it. */
export function volunteerStatusOptionsFor(
  current: VolunteerStatus,
): { value: VolunteerStatus; label: string }[] {
  if (!SYNC_ONLY_VOLUNTEER_STATUSES.includes(current)) return VOLUNTEER_STATUS_OPTIONS
  return [...VOLUNTEER_STATUS_OPTIONS, { value: current, label: VOLUNTEER_STATUS_LABELS[current] }]
}

/** False for people the sync marked as temporarily inactive or left: they cannot join events. */
export function isAssignableVolunteerStatus(value: VolunteerStatus | undefined): boolean {
  return value == null || !SYNC_ONLY_VOLUNTEER_STATUSES.includes(value)
}

export function isVolunteerStatus(value: unknown): value is VolunteerStatus {
  return typeof value === 'string' && VOLUNTEER_STATUS_VALUES.has(value)
}

export function parseVolunteerStatus(value: unknown): VolunteerStatus {
  return isVolunteerStatus(value) ? value : DEFAULT_VOLUNTEER_STATUS
}

export function volunteerStatusLabel(value: unknown): string {
  return VOLUNTEER_STATUS_LABELS[parseVolunteerStatus(value)]
}

const MAP_HIDDEN_VOLUNTEER_STATUSES = new Set<VolunteerStatus>([
  'administration',
  'basic_training',
  'shifts_only',
  'temporarily_inactive',
])

/** Hidden on unit/cockpit maps: מנהלה, חניכה בסיסית, משמרות בלבד, לא פעיל זמנית. */
export function isMapVisibleVolunteerStatus(value: unknown): boolean {
  return !MAP_HIDDEN_VOLUNTEER_STATUSES.has(parseVolunteerStatus(value))
}

/** Green map pins: מתנדב פעיל and חניכה ברכב פרטי. */
export const MAP_LEGEND_VOLUNTEER = `${VOLUNTEER_STATUS_LABELS.active_volunteer} / ${VOLUNTEER_STATUS_LABELS.personal_vehicle_training}`

/** Grey map pins: חניכה טלפונית. */
export const MAP_LEGEND_PHONE = VOLUNTEER_STATUS_LABELS.phone_training
