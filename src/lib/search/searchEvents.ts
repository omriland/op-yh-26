import { leadEnteredAwaitingStamp, leadFacingMissingKm } from '../eventIncomplete'
import { eventReleasedFromEvent } from '../eventResponderRelease'
import { ownParticipation, ownResponderKm, type EventListItem } from '../events'
import { shiftBornBeforeShiftDate, shiftBornFillStamp } from '../shiftBornEvents'
import {
  overlayMissingKmOnDoneStamp,
  viewerStamp,
  withCancelledAwaitingDocumentation,
  type StampDescriptor,
} from '../status'
import type { SearchRole } from './searchRole'

/**
 * The events search may show this role. The database lets a responder read an event
 * they are assigned to before it is released; האירועים שלי hides it, so search does too.
 */
export function eventsForRole<T extends EventListItem>(events: T[], role: SearchRole, today: string): T[] {
  if (role !== 'responder') return events
  return events.filter((event) => eventReleasedFromEvent(event) && !shiftBornBeforeShiftDate(event, today))
}

/** Same stamp as the events lists. */
export function searchEventStamp(event: EventListItem, userId?: string): StampDescriptor {
  return withCancelledAwaitingDocumentation(openEventStamp(event, userId), event.is_cancelled)
}

function openEventStamp(event: EventListItem, userId?: string): StampDescriptor {
  const missingKm = leadFacingMissingKm(event, userId)
  if (event.origin === 'shift') {
    const fillStamp = shiftBornFillStamp({
      status: event.status,
      police_event_id: event.police_event_id,
      treatment_detail: event.treatment_detail,
      treatment_notes: event.treatment_notes,
      location: event.location,
      road_id: event.road?.name,
      treated_count: event.shared_treated?.length ?? 0,
      is_cancelled: event.is_cancelled,
    })
    return overlayMissingKmOnDoneStamp(fillStamp, missingKm)
  }
  const leadEntered = leadEnteredAwaitingStamp(event, userId)
  if (leadEntered) return leadEntered
  const ownStamp = viewerStamp(event.status, ownParticipation(event, userId), ownResponderKm(event, userId))
  return overlayMissingKmOnDoneStamp(ownStamp, missingKm)
}
