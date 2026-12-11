// Sample events for Storybook. Built from the app's own types, all text in Hebrew.
import type { EventListItem, EventResponderSummary } from '../../lib/events'
import type { FreezeViewer } from '../../lib/eventFreeze'
import { cancelledEventStamp, reportingDocumentationStamp, type StampDescriptor } from '../../lib/status'
import { leadFacingMissingKm } from '../../lib/eventIncomplete'
import type { TreatedPlate } from '../../lib/treatedPlates'

/** The shift lead of every sample event. Pass as `viewerId` to see lead-facing gaps. */
export const SAMPLE_LEAD_ID = 'story-shift_lead'
export const SAMPLE_RESPONDER_ID = 'story-responder'

export const ADMIN_VIEWER: FreezeViewer = { userId: 'story-admin', isAdmin: true }
export const RESPONDER_VIEWER: FreezeViewer = { userId: SAMPLE_RESPONDER_ID, isAdmin: false }

type ResponderOverrides = Partial<EventResponderSummary>

function buildResponder(id: string, name: string, overrides: ResponderOverrides = {}): EventResponderSummary {
  return {
    id,
    responder_id: id,
    status: 'done',
    total_km: 12,
    started_at: '2026-11-18T19:10:00Z',
    ended_at: '2026-11-18T20:40:00Z',
    profile: { full_name: name, callsign: 'אלפא 2', vehicles: null },
    ...overrides,
  }
}

const noa = (overrides?: ResponderOverrides) =>
  buildResponder(SAMPLE_RESPONDER_ID, 'נועה כהן', overrides)
const avi = (overrides?: ResponderOverrides) => buildResponder('story-avi', 'אבי לוי', overrides)
const tamar = (overrides?: ResponderOverrides) => buildResponder('story-tamar', 'תמר אברהם', overrides)

function buildEvent(overrides: Partial<EventListItem>): EventListItem {
  return {
    id: 'event-base',
    shift_lead_id: SAMPLE_LEAD_ID,
    created_at: '2026-11-18T19:00:00Z',
    event_date: '2026-11-18',
    police_event_id: '2026118451',
    patrol_callsign: 'אוק 12',
    patrol_callsign_prefix: 'אוק',
    patrol_callsign_number: '12',
    started_at: '2026-11-18T19:10:00Z',
    ended_at: '2026-11-18T20:40:00Z',
    location: 'סמוך למחלף גבעת שמואל',
    status: 'done',
    is_cancelled: false,
    origin: 'manual',
    shift_id: null,
    treatment_detail: null,
    treatment_notes: null,
    emergency_means: false,
    district: { name: 'שלוחת המרכז' },
    event_type: { name: 'תאונת דרכים' },
    road: { name: 'כביש 4' },
    shift_lead: { full_name: 'דנה לוי', callsign: 'שלום 5' },
    secondary_leads: [],
    last_saved: { full_name: 'דנה לוי' },
    shift: null,
    shared_treated: [],
    responders: [noa(), avi()],
    has_image: false,
    ...overrides,
  }
}

export const DRAFT_EVENT = buildEvent({
  id: 'event-draft',
  status: 'draft',
  police_event_id: null,
  patrol_callsign_number: null,
  patrol_callsign: null,
  started_at: null,
  ended_at: null,
  location: null,
  road: null,
  event_type: { name: 'פנצ׳ר' },
  responders: [],
})

export const PENDING_EVENT = buildEvent({
  id: 'event-pending',
  status: 'in_progress',
  event_type: { name: 'רכב תקוע' },
  road: { name: 'כביש 1' },
  location: 'קילומטר 42, לכיוון ירושלים',
  police_event_id: '2026118452',
  responders: [
    noa({ status: 'pending', total_km: null, started_at: null, ended_at: null }),
    avi({ status: 'in_progress', total_km: null, ended_at: null }),
  ],
})

export const PARTIAL_EVENT = buildEvent({
  id: 'event-partial',
  status: 'partial',
  event_type: { name: 'מילוי דלק' },
  road: { name: 'כביש 6' },
  location: 'מחלף שורק',
  police_event_id: '2026118453',
  ended_at: null,
  responders: [noa(), avi({ status: 'pending', total_km: null, started_at: null, ended_at: null })],
})

export const DONE_EVENT = buildEvent({
  id: 'event-done',
  status: 'done',
  event_type: { name: 'החלפת גלגל' },
  road: { name: 'כביש 2' },
  location: 'צומת חדרה מזרח',
  police_event_id: '2026118454',
  responders: [noa(), avi(), tamar()],
  secondary_leads: [
    { user_id: 'story-lead-2', full_name: 'רונית שמעוני', callsign: 'שלום 7', locked: false },
  ],
})

export const MISSING_KM_EVENT = buildEvent({
  id: 'event-missing-km',
  status: 'done',
  event_type: { name: 'פינוי רכב' },
  road: { name: 'כביש 40' },
  location: 'מחלף נשר',
  police_event_id: '2026118455',
  responders: [noa({ total_km: null }), avi()],
})

export const CANCELLED_EVENT = buildEvent({
  id: 'event-cancelled',
  status: 'done',
  is_cancelled: true,
  event_type: { name: 'תאונת דרכים' },
  road: { name: 'כביש 90' },
  location: 'צומת בית שאן',
  police_event_id: '2026118456',
  responders: [],
})

export const FROZEN_EVENT = buildEvent({
  id: 'event-frozen',
  status: 'done',
  event_type: { name: 'גרירה' },
  road: { name: 'כביש 5' },
  location: 'מחלף אלעד',
  police_event_id: '2026118457',
  frozen_over_60km: true,
  responders: [noa({ total_km: 74, frozen_over_60km: true }), avi()],
})

export const FROZEN_DUPLICATE_EVENT = buildEvent({
  id: 'event-frozen-duplicate',
  status: 'done',
  event_type: { name: 'גרירה' },
  police_event_id: '2026118458',
  frozen_suspicious_duplicate: true,
  responders: [noa({ frozen_suspicious_duplicate: true }), avi()],
})

export const ATTACHMENT_EVENT = buildEvent({
  id: 'event-attachment',
  status: 'done',
  event_type: { name: 'נזק לשילוט' },
  road: { name: 'כביש 20' },
  location: 'איילון דרום',
  police_event_id: '2026118459',
  has_image: true,
})

/** A manual event and the shift report it shares a number with. */
export const JOINT_MANUAL_EVENT = buildEvent({
  id: 'event-joint-manual',
  police_event_id: '2026118460',
  event_type: { name: 'תאונת דרכים' },
  location: 'מחלף קיסריה',
})

export const JOINT_SHIFT_EVENT = buildEvent({
  id: 'event-joint-shift',
  origin: 'shift',
  shift_id: 'shift-joint',
  police_event_id: '2026118460',
  event_type: { name: 'תאונת דרכים' },
  shift_lead_id: null,
  shift_lead: null,
  shift: {
    shift_date: '2026-11-18',
    shift_kind: 'morning',
    vehicle_type: 'patrol_center',
    personal_vehicle: null,
  },
})

/** The stamp a shift lead sees for this event: cancelled, missing KM, or its status. */
export function sampleStampFor(event: EventListItem): StampDescriptor {
  const missingKm = leadFacingMissingKm(event, SAMPLE_LEAD_ID)
  return cancelledEventStamp(reportingDocumentationStamp(event.status, missingKm), event.is_cancelled)
}

/** Every status tone, in the order a unit list shows them. */
export const SAMPLE_EVENTS: EventListItem[] = [
  PENDING_EVENT,
  PARTIAL_EVENT,
  DONE_EVENT,
  MISSING_KM_EVENT,
  DRAFT_EVENT,
  FROZEN_EVENT,
  CANCELLED_EVENT,
  ATTACHMENT_EVENT,
]

export const SAMPLE_TREATED_PLATES: TreatedPlate[] = [
  {
    plate_number: '1234567',
    model: 'קורולה',
    color: 'לבן',
    left_where: 'חניון המחלף',
    manufacturer: 'טויוטה',
    logo_slug: 'toyota',
    details_status: 'ready',
  },
  {
    plate_number: '87654321',
    model: 'מאזדה 3',
    color: 'אפור',
    left_where: null,
    manufacturer: 'מאזדה',
    logo_slug: 'mazda',
    details_status: 'ready',
  },
  {
    plate_number: '5566778',
    model: null,
    color: null,
    left_where: null,
    manufacturer: null,
    logo_slug: null,
    details_status: 'pending',
  },
]
