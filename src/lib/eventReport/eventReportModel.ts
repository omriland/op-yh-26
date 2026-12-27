import { odometerReadingsInKm, odometerUnitOf } from '../odometerUnit'
import { DOCUMENTED_EVENT_KM_LABEL, documentedEventKmTotal } from '../documentedEventKm'
import { isOtherEventTypeName } from '../eventForm'
import { EVENT_MEDIA_TAKEN_WHEN_LABEL, type EventMediaTakenWhen } from '../eventMedia'
import {
  MAIN_LEAD_LABEL,
  MAIN_LEAD_LABEL_SHORT,
  SECONDARY_LEAD_LABEL,
  mapSecondaryLeadRows,
  type LeadPerson,
} from '../eventShiftLeads'
import type { EventDetail, EventResponderDetail } from '../events'
import { formatDate, formatEndTime, formatNumber, formatPlate, formatTime } from '../format'
import { plateLabel } from '../plateTypes'
import { ON_SITE_PATROL_LABEL } from '../onSitePatrol'
import { formatPatrolCallsign, resolvePatrolCallsign } from '../patrolCallsign'
import { SHIFT_KIND_LABELS, VEHICLE_TYPE_LABELS } from '../shifts'
import { treatedVehicleKey, type TreatedPlate } from '../treatedPlates'

/** What the PDF says, with no drawing in it. The event status is left out on purpose. */
export type EventReport = {
  title: string
  subtitle: string
  issuedAt: string
  issuedBy: string
  sections: ReportSection[]
  photos: ReportPhoto[]
}

export type ReportPhoto = { caption: string; jpeg: Uint8Array }
export type ReportRow = { label: string; value: string }
/** `width` is a share of the row, relative to the other columns. */
export type ReportColumn = { label: string; width: number; numeric?: boolean }
export type ReportEntry = { title?: string; caption?: string; rows: ReportRow[] }

export type ReportSection =
  | { kind: 'ledger'; heading: string; rows: ReportRow[] }
  | {
      kind: 'table'
      heading: string
      columns: ReportColumn[]
      rows: string[][]
      total?: ReportRow
    }
  | { kind: 'entries'; heading: string; entries: ReportEntry[] }
  | { kind: 'text'; heading: string; text: string }

/** One picture of the event. Videos never get here. */
export type EventReportPhoto = {
  takenWhen: EventMediaTakenWhen
  createdAt: string
  caption: string | null
  plates: Pick<TreatedPlate, 'plate_type' | 'plate_number'>[]
  jpeg: Uint8Array
}

export type EventReportInput = {
  event: EventDetail
  /** Treated vehicle counts stored on the event itself (events opened from a shift). */
  sharedTreated: EventResponderDetail['treated']
  photos: EventReportPhoto[]
  issuedBy: string
  issuedAt: Date
}

const MISSING = '—'
const NO_TREATED_VEHICLES = 'לא תועדו מספרי רכב.'
const TREATED_VEHICLES_HEADING = 'רכבים שטופלו'
const ROUTE_LABEL = 'נתיב נסיעה'
const TREATMENT_HEADING = 'תיעוד הטיפול'

const israelDateFormatter = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const israelTimeFormatter = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function canExportEventReport(roles: readonly string[]): boolean {
  return roles.includes('admin') || roles.includes('super_admin')
}

export function eventReportFileName(
  event: Pick<EventDetail, 'police_event_id' | 'event_date'>,
): string {
  return `דוח-אירוע-${event.police_event_id?.trim() || formatDate(event.event_date)}.pdf`
}

export function buildEventReport(input: EventReportInput): EventReport {
  const { event } = input
  const isShiftEvent = event.origin === 'shift'
  const reportName = isShiftEvent ? 'דוח אירוע ממשמרת' : 'דוח אירוע'
  return {
    title: `${reportName} ${event.police_event_id?.trim() || 'ללא מספר'}`,
    subtitle: [formatDate(event.event_date), roadTitle(event.road?.name), event.location?.trim()]
      .filter(Boolean)
      .join(' · '),
    issuedAt: formatIsraelDateTime(input.issuedAt),
    issuedBy: orMissing(input.issuedBy),
    sections: isShiftEvent ? shiftEventSections(input) : regularEventSections(event),
    photos: orderedPhotos(input.photos).map((photo) => ({
      caption: photoCaption(photo),
      jpeg: photo.jpeg,
    })),
  }
}

/** Most roads are stored as a bare number, which says nothing without its label. */
function roadTitle(name: string | undefined): string | undefined {
  return name && /^\d+$/.test(name.trim()) ? `כביש ${name.trim()}` : name
}

function regularEventSections(event: EventDetail): ReportSection[] {
  const sections: ReportSection[] = [
    { kind: 'ledger', heading: 'פרטי האירוע', rows: regularEventRows(event) },
    respondersSection(event),
    treatedVehiclesSection(event.responders.flatMap((responder) => responder.treated_plates)),
    {
      kind: 'entries',
      heading: TREATMENT_HEADING,
      entries: event.responders.map(responderTreatmentEntry),
    },
  ]
  const notes = event.notes?.trim()
  if (notes) sections.push({ kind: 'text', heading: 'הערות האחמ״ש', text: notes })
  return sections
}

function regularEventRows(event: EventDetail): ReportRow[] {
  const callsign = resolvePatrolCallsign({
    prefix: event.patrol_callsign_prefix,
    number: event.patrol_callsign_number,
    legacy: event.patrol_callsign,
  })
  const totalKm = documentedEventKmTotal(event.responders)
  return [
    ...eventTypeRows(event),
    row('תאריך', formatDate(event.event_date)),
    row('מספר אירוע', event.police_event_id),
    row('זמן התחלה', formatTime(event.started_at)),
    row('שלוחה', event.district?.name),
    row('זמן סיום', formatEndTime(event.ended_at, event.event_date)),
    ...optionalRow('תחנה', event.station),
    row('כביש', event.road?.name),
    ...leadRows(event),
    row('מיקום', event.location),
    row('או״ק ניידת', formatPatrolCallsign(callsign.prefix, callsign.number)),
    row('נת״צ', yesOrNo(event.bus_lane)),
    ...optionalRow('מיקום הנת״צ', event.bus_lane_location),
    row(DOCUMENTED_EVENT_KM_LABEL, totalKm === null ? null : `${formatNumber(totalKm)} ק״מ`),
  ]
}

function respondersSection({ responders, event_date }: EventDetail): ReportSection {
  return {
    kind: 'table',
    heading: 'כוננים',
    columns: [
      { label: 'שם', width: 23 },
      { label: 'או״ק', width: 9 },
      { label: 'התחלה', width: 10 },
      { label: 'סיום', width: 14 },
      { label: 'רכב הכונן', width: 16 },
      { label: 'מד אוץ התחלה', width: 16, numeric: true },
      { label: 'מד אוץ סיום', width: 14, numeric: true },
      { label: 'ק״מ', width: 9, numeric: true },
    ],
    rows: responders.map((responder) => {
      const odometerKm = odometerReadingsInKm(
        responder.odometer_start,
        responder.odometer_end,
        odometerUnitOf(responder.odometer_unit),
      )
      return [
        responderName(responder),
        orMissing(responder.profile?.callsign),
        orMissing(formatTime(responder.started_at)),
        orMissing(formatEndTime(responder.ended_at, event_date)),
        responder.vehicle_plate ? formatPlate(responder.vehicle_plate) : MISSING,
        numberOrMissing(odometerKm.start),
        numberOrMissing(odometerKm.end),
        numberOrMissing(responder.total_km),
      ]
    }),
    total: row(DOCUMENTED_EVENT_KM_LABEL, numberOrMissing(documentedEventKmTotal(responders))),
  }
}

function responderTreatmentEntry(responder: EventResponderDetail): ReportEntry {
  return {
    title: responderName(responder),
    caption: `או״ק ${orMissing(responder.profile?.callsign)}`,
    rows: [
      row(ROUTE_LABEL, responder.route),
      row('אמצעים', yesOrNo(responder.emergency_means)),
      row(TREATED_VEHICLES_HEADING, treatedCounts(responder.treated)),
      row('פירוט הטיפול', responder.treatment_detail),
      row('הערות לטיפול', responder.treatment_notes),
    ],
  }
}

function shiftEventSections({ event, sharedTreated }: EventReportInput): ReportSection[] {
  const treatedPlates = [
    ...event.treated_plates,
    ...event.responders.flatMap((responder) => responder.treated_plates),
  ]
  return [
    {
      kind: 'ledger',
      heading: 'פרטי האירוע',
      rows: [
        ...eventTypeRows(event),
        row('תאריך', formatDate(event.event_date)),
        row('מספר אירוע', event.police_event_id),
        ...leadRows(event),
        row('כביש', event.road?.name),
        row(ON_SITE_PATROL_LABEL, event.on_site_patrol),
        row('מיקום', event.location),
      ],
    },
    { kind: 'ledger', heading: 'פרטי המשמרת', rows: shiftRows(event.shift) },
    {
      kind: 'table',
      heading: 'צוות המשמרת',
      columns: [
        { label: 'שם', width: 70 },
        { label: 'או״ק', width: 30 },
      ],
      rows: event.responders.map((responder) => [
        responderName(responder),
        orMissing(responder.profile?.callsign),
      ]),
    },
    treatedVehiclesSection(treatedPlates),
    {
      kind: 'entries',
      heading: TREATMENT_HEADING,
      entries: [
        {
          rows: [
            row(TREATED_VEHICLES_HEADING, treatedCounts(sharedTreated)),
            row('פירוט הטיפול', event.treatment_detail),
            row('הערות', event.treatment_notes),
          ],
        },
        ...event.responders.filter(hasOwnTreatment).map(crewTreatmentEntry),
      ],
    },
  ]
}

/** The crew shares one report, but a member can also have filled their own row. */
function hasOwnTreatment(responder: EventResponderDetail): boolean {
  return Boolean(
    responder.treated.length > 0 ||
      responder.treatment_detail?.trim() ||
      responder.treatment_notes?.trim(),
  )
}

function crewTreatmentEntry(responder: EventResponderDetail): ReportEntry {
  const entry = responderTreatmentEntry(responder)
  // The shift holds the route and the vehicle, never one crew member.
  return { ...entry, rows: entry.rows.filter(({ label }) => label !== ROUTE_LABEL) }
}

function shiftRows(shift: EventDetail['shift']): ReportRow[] {
  const hours =
    shift?.starts_at && shift.ends_at
      ? `${formatIsraelTime(shift.starts_at)} עד ${formatIsraelTime(shift.ends_at)}`
      : null
  const personalPlate = shift?.personal_vehicle?.plate_number
  return [
    row('שם משמרת', shift && SHIFT_KIND_LABELS[shift.shift_kind]),
    row('סוג רכב', shift && VEHICLE_TYPE_LABELS[shift.vehicle_type]),
    row('שעות', hours),
    row('תאריך המשמרת', shift && formatDate(shift.shift_date)),
    ...optionalRow('לוחית', personalPlate && formatPlate(personalPlate)),
  ]
}

function treatedVehiclesSection(plates: readonly TreatedPlate[]): ReportSection {
  if (plates.length === 0) {
    return { kind: 'text', heading: TREATED_VEHICLES_HEADING, text: NO_TREATED_VEHICLES }
  }
  return {
    kind: 'table',
    heading: TREATED_VEHICLES_HEADING,
    columns: [
      { label: 'מספר רכב', width: 20 },
      { label: 'יצרן ודגם', width: 28 },
      { label: 'צבע', width: 16 },
      { label: 'היכן הושאר', width: 36 },
    ],
    rows: recordsByVehicle(plates).map((records) => [
      plateText(records[0]),
      everyValue(records.map(vehicleName)),
      everyValue(records.map((record) => record.color)),
      everyValue(records.map((record) => record.left_where)),
    ]),
  }
}

function plateText({ plate_type, plate_number }: Pick<TreatedPlate, 'plate_type' | 'plate_number'>): string {
  return plateLabel(plate_type, plate_number)
}

/** Two volunteers can log the same vehicle: one row, with what each of them wrote. */
function recordsByVehicle(plates: readonly TreatedPlate[]): TreatedPlate[][] {
  const byVehicle = new Map<string, TreatedPlate[]>()
  for (const plate of plates) {
    const key = treatedVehicleKey(plate)
    byVehicle.set(key, [...(byVehicle.get(key) ?? []), plate])
  }
  return [...byVehicle.values()]
}

function everyValue(values: readonly (string | null)[]): string {
  const written = values.map((value) => value?.trim()).filter(Boolean)
  return orMissing([...new Set(written)].join(' / '))
}

function vehicleName({ manufacturer, model }: TreatedPlate): string {
  const maker = manufacturer?.trim() ?? ''
  const modelName = model?.trim() ?? ''
  if (modelName.includes(maker)) return modelName
  return `${maker} ${modelName}`.trim()
}

function eventTypeRows(event: EventDetail): ReportRow[] {
  const detail = isOtherEventTypeName(event.event_type?.name) ? event.event_type_detail : null
  return [row('סוג אירוע', event.event_type?.name), ...optionalRow('פירוט', detail)]
}

function leadRows(event: EventDetail): ReportRow[] {
  const secondaryLeads = mapSecondaryLeadRows(event.secondary_leads)
  return [
    row(secondaryLeads.length > 0 ? MAIN_LEAD_LABEL : MAIN_LEAD_LABEL_SHORT, leadName(event.shift_lead)),
    ...secondaryLeads.map((lead) => row(SECONDARY_LEAD_LABEL, leadName(lead))),
  ]
}

function leadName(lead: LeadPerson | null): string | null {
  if (!lead) return null
  return lead.callsign ? `${lead.full_name} (${lead.callsign})` : lead.full_name
}

function orderedPhotos(photos: readonly EventReportPhoto[]): EventReportPhoto[] {
  const byCreated = [...photos].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return [
    ...byCreated.filter((photo) => photo.takenWhen === 'before_treatment'),
    ...byCreated.filter((photo) => photo.takenWhen === 'during_after_treatment'),
  ]
}

function photoCaption({ takenWhen, plates, caption }: EventReportPhoto): string {
  return [EVENT_MEDIA_TAKEN_WHEN_LABEL[takenWhen], ...plates.map(plateText), caption?.trim()]
    .filter(Boolean)
    .join(' · ')
}

function treatedCounts(treated: EventResponderDetail['treated']): string {
  return treated.map(({ kind, quantity }) => `${kind?.name ?? 'רכב'} × ${quantity}`).join(', ')
}

function responderName(responder: EventResponderDetail): string {
  return responder.profile?.full_name ?? 'מתנדב'
}

function row(label: string, value: string | null | undefined): ReportRow {
  return { label, value: orMissing(value) }
}

function optionalRow(label: string, value: string | null | undefined): ReportRow[] {
  return value?.trim() ? [row(label, value)] : []
}

function orMissing(value: string | null | undefined): string {
  return value?.trim() || MISSING
}

function numberOrMissing(value: number | null): string {
  return value === null ? MISSING : formatNumber(value)
}

function yesOrNo(value: boolean): string {
  return value ? 'כן' : 'לא'
}

function formatIsraelTime(iso: string): string {
  return israelTimeFormatter.format(new Date(iso))
}

function formatIsraelDateTime(date: Date): string {
  return `${israelDateFormatter.format(date).replace(/\//g, '.')}, ${israelTimeFormatter.format(date)}`
}
