// Sample data for the event form fields and event dialogs in Storybook. All text in Hebrew.
import type { AssignableUser } from '../../lib/eventForm'
import type { EventLocationRow } from '../../lib/eventLocationsQueue'
import type { SaveRuleIssue } from '../../lib/eventSaveRules'
import type { SecondaryLead } from '../../lib/eventShiftLeads'
import type { LocationPlaceFields } from '../../lib/systemDistricts'
import { SAMPLE_TREATED_PLATES } from './events'

export const SAMPLE_SHIFT_LEAD_USERS: AssignableUser[] = [
  { id: 'story-lead-dana', full_name: 'דנה לוי', callsign: 'שלום 5', hasVehicle: true },
  { id: 'story-lead-yossi', full_name: 'יוסי מזרחי', callsign: 'שלום 7', hasVehicle: true },
  { id: 'story-lead-ronit', full_name: 'רונית שפירא', callsign: 'שלום 9', hasVehicle: false },
  { id: 'story-lead-eli', full_name: 'אלי ברק', callsign: 'שלום 12', hasVehicle: true },
]

export const SAMPLE_SECONDARY_LEADS: SecondaryLead[] = [
  {
    user_id: 'story-lead-yossi',
    full_name: 'יוסי מזרחי',
    callsign: 'שלום 7',
    locked: false,
  },
  {
    user_id: 'story-lead-ronit',
    full_name: 'רונית שפירא',
    callsign: 'שלום 9',
    locked: true,
  },
]

export const EMPTY_LOCATION_PLACE: LocationPlaceFields = {
  location: '',
  location_place_id: null,
  location_lat: null,
  location_lng: null,
}

export const PICKED_LOCATION_PLACE: LocationPlaceFields = {
  location: 'מחלף גבעת שמואל, כביש 4',
  location_place_id: 'story-place-1',
  location_lat: 32.0753,
  location_lng: 34.8512,
}

function buildLocationRow(overrides: Partial<EventLocationRow>): EventLocationRow {
  return {
    id: 'location-base',
    event_date: '2026-11-18',
    created_at: '2026-11-18T19:00:00Z',
    police_event_id: '2026118451',
    location: 'סמוך למחלף גבעת שמואל',
    location_place_id: null,
    location_lat: null,
    location_lng: null,
    location_pin_source: null,
    status: 'done',
    is_cancelled: false,
    bus_lane: false,
    road: { name: 'כביש 4' },
    event_type: { name: 'תאונת דרכים' },
    shift_lead: { full_name: 'דנה לוי', callsign: 'שלום 5' },
    secondary_leads: [],
    responders: [{ id: 'story-responder' }],
    ...overrides,
  }
}

export const SAMPLE_LOCATION_ROWS: EventLocationRow[] = [
  buildLocationRow({ id: 'location-1' }),
  buildLocationRow({
    id: 'location-2',
    police_event_id: '2026118452',
    location: null,
    event_type: { name: 'רכב תקוע' },
    road: { name: 'כביש 1' },
    shift_lead: { full_name: 'יוסי מזרחי', callsign: 'שלום 7' },
  }),
  buildLocationRow({
    id: 'location-3',
    police_event_id: null,
    location: 'מחלף לטרון',
    location_place_id: 'story-place-3',
    location_lat: 31.8398,
    location_lng: 34.9792,
    location_pin_source: 'places',
    road: null,
  }),
]

export const PHOTO_PROMPT_ISSUE: SaveRuleIssue = {
  id: 'vehicle_photos',
  severity: 'notify',
  title: 'לא צורפו תמונות לרכבים',
  message: 'לא צורפו תמונות לרכבים שטופלו.',
  proceedLabel: 'שמירה בלי תמונות',
  vehicles: SAMPLE_TREATED_PLATES.slice(0, 2),
  note: 'יש תמונות באירוע שלא שויכו לאף רכב.',
}

export const MISSING_DETAILS_ISSUE: SaveRuleIssue = {
  id: 'missing_details',
  severity: 'notify',
  title: 'חסרים פרטים באירוע',
  message: 'לא מולאו מיקום וסוג אירוע. אפשר לשמור עכשיו ולהשלים אחר כך.',
}
