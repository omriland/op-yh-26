import { VOLUNTEER_STATUS_LABELS, type VolunteerStatus } from './volunteerStatus'

export type MapPinStatusTone = 'volunteer' | 'vehicleTraining' | 'phoneTraining'

/** Lucide UserRound, GraduationCap and Phone, as stroke paths in a 24×24 box. Never mirror. */
export const MAP_PIN_STATUS_ICON_PATHS: Record<MapPinStatusTone, readonly string[]> = {
  volunteer: ['M7 8a5 5 0 1 0 10 0a5 5 0 1 0-10 0', 'M20 21a8 8 0 0 0-16 0'],
  vehicleTraining: [
    'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z',
    'M22 10v6',
    'M6 12.5V16a6 3 0 0 0 12 0v-3.5',
  ],
  phoneTraining: [
    'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
  ],
}

export const MAP_PIN_LEGEND_STATUSES: readonly { tone: MapPinStatusTone; label: string }[] = [
  { tone: 'volunteer', label: VOLUNTEER_STATUS_LABELS.active_volunteer },
  { tone: 'vehicleTraining', label: VOLUNTEER_STATUS_LABELS.personal_vehicle_training },
  { tone: 'phoneTraining', label: VOLUNTEER_STATUS_LABELS.phone_training },
]

export function mapPinStatusTone(status: VolunteerStatus): MapPinStatusTone {
  if (status === 'personal_vehicle_training') return 'vehicleTraining'
  if (status === 'phone_training') return 'phoneTraining'
  return 'volunteer'
}

/** The colors come from these classes, shared by the pins and the legend. */
export function mapPinStatusClass(tone: MapPinStatusTone, unavailable: boolean): string {
  return unavailable ? 'map-pin-status map-pin-status--unavailable' : `map-pin-status map-pin-status--${tone}`
}
