import { fetchDuplicateClusters } from '../duplicateEventsReport'
import { approveEventFreeze, deleteEvent, eventDeleteConfirmBody } from '../events'
import { eventFreezeFlagsFromRow } from '../eventFreeze'
import { loadEventsByResponderReport, type EventsByResponderRow } from '../eventsByResponderReport'
import {
  defaultFuelRefundRange,
  isValidFuelRefundRange,
} from '../fuelRefundReport'
import { formatDate, formatDayHeading, formatNumber, formatTime } from '../format'
import {
  applyLeadKmFromOdometer,
  hideEventFromKmDiscrepancy,
  loadKmDiscrepancyReport,
  policeEventLabel,
} from '../kmDiscrepancyReport'
import { fetchKmExceptionRows, KM_EXCEPTION_THRESHOLD } from '../kmExceptionsReport'
import {
  documentationFillLabel,
  loadOpenDocumentationReport,
} from '../openDocumentationReport'
import {
  DEFAULT_INACTIVE_DAYS,
  NEVER_SIGNED_IN_LABEL,
  isValidInactiveDays,
  lastSeenLabel,
  loadInactiveMembers,
} from './inactiveMembersReport'
import {
  DEFAULT_SUMMARY_GROUP,
  SUMMARY_GROUP_OPTIONS,
  loadActivitySummary,
  sortSummaryTableRows,
  summaryColumns,
  summaryCsvFromTable,
  summaryRowsToTable,
  summaryTotalsFromTable,
} from './summaryReport'
import { loadSummaryDetailRows } from './summaryDetail'
import type { ReportKind, ReportTableRow } from './types'

function person(name: string | null | undefined, callsign: string | null | undefined): string {
  return [name, callsign].filter(Boolean).join(' · ') || '—'
}

function lead(callsign: string | null | undefined, name: string | null | undefined): string {
  return [callsign, name].filter(Boolean).join(' · ') || '—'
}

function km(value: number | null): string {
  return value == null ? '—' : formatNumber(value)
}

function place(road: string | null | undefined, location: string | null | undefined): string {
  return [road, location].filter(Boolean).join(' · ') || '—'
}

function eventType(name: string | null | undefined, cancelled?: boolean): string {
  const label = cancelled ? ['בוטל', name].filter(Boolean).join(' · ') : name
  return label || '—'
}

function requireRange(inputs: { from?: string; to?: string }): { from: string; to: string } | null {
  const defaults = defaultFuelRefundRange()
  const from = inputs.from ?? defaults.from
  const to = inputs.to ?? defaults.to
  if (!isValidFuelRefundRange(from, to)) return null
  return { from, to }
}

function eventsByResponderTableRow(row: EventsByResponderRow): ReportTableRow {
  const responder = person(row.responder_name, row.responder_callsign)
  const placeText = place(row.road_name, row.location)
  const leadText = lead(row.shift_lead_callsign, row.shift_lead_name)
  return {
    id: row.id,
    eventId: row.event_id,
    groupKey: row.responder_id,
    groupLabel: responder,
    searchText: [responder, row.police_event_id ?? '', placeText, row.district_name ?? ''].join(' '),
    freeze: eventFreezeFlagsFromRow(row),
    values: [
      responder,
      formatDate(row.event_date),
      policeEventLabel(row.police_event_id, row.is_cancelled),
      eventType(row.event_type_name),
      row.district_name ?? '—',
      placeText,
      leadText,
      km(row.total_km),
    ],
  }
}

const openDocumentation: ReportKind = {
  id: 'open_documentation',
  caseCount: 'rows',
  title: 'אירועים שהוזנו ע״י אחמ״ש ולא נסגרו ע״י מתנדב',
  includes: 'אירועים שהוזנו על ידי אחמ״ש ומתנדב טרם השלים את התיעוד שלהם',
  audience: 'admin_and_shift_lead',
  hasDateRange: true,
  hasPeriodPicker: true,
  defaultRecentDays: 90,
  searchPlaceholder: 'מתנדב, אירוע או מיקום',
  csvFilename: 'אירועים-פתוחים-לתיעוד.csv',
  columns: [
    { id: 'police', header: 'מס אירוע', numeric: true },
    { id: 'date', header: 'תאריך', numeric: true },
    { id: 'responder', header: 'מתנדב' },
    { id: 'lead', header: 'אחמ״ש' },
    { id: 'place', header: 'כביש ומיקום' },
    { id: 'fill', header: 'סטטוס תיעוד' },
  ],
  async load(inputs) {
    const range = requireRange(inputs)
    if (!range || !inputs.viewer) return []
    const rows = await loadOpenDocumentationReport(range.from, range.to, inputs.viewer)
    return rows.map((row): ReportTableRow => {
      const responder = person(row.responder_name, row.responder_callsign)
      const placeText = place(row.road_name, row.location)
      return {
        id: row.id,
        eventId: row.event_id,
        searchText: [responder, row.police_event_id ?? '', placeText].join(' '),
        freeze: eventFreezeFlagsFromRow(row),
        values: [
          row.police_event_id ?? '—',
          formatDate(row.event_date),
          responder,
          person(row.shift_lead_name, row.shift_lead_callsign),
          placeText,
          documentationFillLabel(row.fill_status),
        ],
      }
    })
  },
}

const eventsByResponder: ReportKind = {
  id: 'events_by_responder',
  title: 'אירועים לפי מתנדב',
  includes: 'כל האירועים של כל מתנדב בטווח התאריכים שנבחר',
  audience: 'admin_and_shift_lead',
  hasDateRange: true,
  hasPeriodPicker: true,
  searchPlaceholder: 'מתנדב, אירוע או מיקום',
  csvFilename: 'אירועים-לפי-מתנדב.csv',
  columns: [
    { id: 'responder', header: 'מתנדב' },
    { id: 'date', header: 'תאריך', numeric: true },
    { id: 'police', header: 'מספר אירוע', numeric: true },
    { id: 'type', header: 'סוג אירוע' },
    { id: 'district', header: 'שלוחה' },
    { id: 'place', header: 'כביש ומיקום' },
    { id: 'lead', header: 'אחמ״ש' },
    { id: 'km', header: 'ק״מ', numeric: true },
  ],
  async load(inputs) {
    const range = requireRange(inputs)
    if (!range) return []
    const rows = await loadEventsByResponderReport(range.from, range.to)
    return rows.map(eventsByResponderTableRow)
  },
}

const kmDiscrepancy: ReportKind = {
  id: 'km_discrepancy',
  caseCount: 'rows',
  title: 'אירועים עם פערי דיווח ק״מ',
  includes:
    'אירועים בהם יש פער של 10 ק״מ או יותר בין דיווח האחמ״ש לבין הק״מ שהזין המתנדב. פערים קטנים מ־10 ק״מ מאושרים אוטומטית למספר הגבוה יותר',
  audience: 'admin',
  hasDateRange: true,
  hasPeriodPicker: true,
  defaultRecentDays: 90,
  undoableActions: true,
  searchPlaceholder: 'מתנדב, אירוע או מיקום',
  csvFilename: 'פערי-דיווח-קמ.csv',
  columns: [
    { id: 'police', header: 'מספר אירוע', numeric: true },
    { id: 'date', header: 'תאריך', numeric: true },
    { id: 'place', header: 'כביש ומיקום' },
    { id: 'responder', header: 'מתנדב' },
    { id: 'lead', header: 'אחמ״ש' },
    { id: 'lead_km', header: 'ק״מ אחמ״ש', numeric: true },
    { id: 'responder_km', header: 'ק״מ מתנדב', numeric: true },
    { id: 'diff', header: 'הפרש', numeric: true },
  ],
  action: {
    columnId: 'responder_km',
    hoverText: 'החלפת הקילומטרים של האחמ״ש במספר זה',
    confirmTitle: 'החלפת קילומטרים?',
    confirmBody: (row) =>
      `הקילומטרים שהזין האחמ״ש יוחלפו ב־${formatNumber(row.actionValue ?? 0)} ק״מ לפי מד האוץ של המתנדב.`,
    undoMessage: (row) =>
      `ק״מ האחמ״ש יוחלף ב־${formatNumber(row.actionValue ?? 0)} ק״מ לפי מד האוץ של המתנדב`,
    async apply(row) {
      if (!row.assignmentId) throw new Error('missing assignment')
      await applyLeadKmFromOdometer(row.assignmentId)
    },
  },
  commands: [
    {
      id: 'keep_lead_km',
      label: 'השארת ק״מ אחמ״ש',
      variant: 'secondary',
      confirmTitle: 'להשאיר את ק״מ האחמ״ש?',
      confirmBody: () =>
        'הקילומטרים של האחמ״ש יישארו כפי שהם, והאירוע לא יופיע יותר בדוח הזה. הקילומטרים של המתנדב לא ישתנו.',
      confirmLabel: 'השארת ק״מ אחמ״ש',
      loadingLabel: 'מסתיר…',
      successToast: 'האירוע הוסתר מהדוח',
      failToast: 'הסתרת האירוע נכשלה. בדקו את החיבור ונסו שוב.',
      undoMessage: () => 'ק״מ האחמ״ש והמתנדב יישארו כפי שהם והאירוע יוסר מהדוח',
      settlesWholeEvent: true,
      visible: (row, viewer) => Boolean(viewer.isAdmin && row.eventId),
      async apply(row) {
        if (!row.eventId) throw new Error('missing event')
        await hideEventFromKmDiscrepancy(row.eventId)
      },
    },
  ],
  async load(inputs) {
    const range = requireRange(inputs)
    if (!range) return []
    const rows = await loadKmDiscrepancyReport(range.from, range.to)
    return rows.map((row): ReportTableRow => {
      const responder = person(row.responder_name, row.responder_callsign)
      const placeText = place(row.road_name, row.location)
      return {
        id: row.id,
        eventId: row.event_id,
        assignmentId: row.assignment_id,
        actionValue: row.responder_km,
        searchText: [responder, row.police_event_id ?? '', placeText].join(' '),
        freeze: eventFreezeFlagsFromRow(row),
        values: [
          policeEventLabel(row.police_event_id, row.is_cancelled),
          formatDate(row.event_date),
          placeText,
          responder,
          person(row.shift_lead_name, row.shift_lead_callsign),
          formatNumber(row.lead_km),
          formatNumber(row.responder_km),
          formatNumber(row.diff),
        ],
      }
    })
  },
}

const kmExceptions: ReportKind = {
  id: 'km_exceptions',
  caseCount: 'rows',
  previewEventOnHover: true,
  title: 'חריגי ק״מ',
  includes: `אירועים עם ${KM_EXCEPTION_THRESHOLD} ק״מ ומעלה`,
  audience: 'admin_and_shift_lead',
  hasDateRange: true,
  hasPeriodPicker: true,
  defaultRecentDays: 90,
  csvFilename: 'חריגי-קמ.csv',
  columns: [
    { id: 'date', header: 'תאריך', numeric: true },
    { id: 'responder', header: 'מתנדב' },
    { id: 'km', header: 'ק״מ', numeric: true },
    { id: 'type', header: 'סוג אירוע' },
    { id: 'place', header: 'כביש / מיקום' },
    { id: 'lead', header: 'אחמ״ש' },
    { id: 'police', header: 'מספר אירוע', numeric: true },
  ],
  async load(inputs) {
    const range = requireRange(inputs)
    if (!range) return []
    const rows = await fetchKmExceptionRows(range.from, range.to)
    return rows.map(
      (row): ReportTableRow => ({
        id: `${row.event_id}:${row.responder_callsign}:${row.total_km}`,
        eventId: row.event_id,
        groupKey: row.event_date,
        groupLabel: formatDayHeading(row.event_date),
        freeze: eventFreezeFlagsFromRow(row),
        values: [
          formatDate(row.event_date),
          person(row.responder_name, row.responder_callsign),
          formatNumber(row.total_km),
          eventType(row.event_type_name, row.is_cancelled),
          place(row.road_name, row.location),
          row.shift_lead_name ?? '—',
          row.police_event_id ?? '—',
        ],
      }),
    )
  },
  commands: [
    {
      id: 'approve_over_60km',
      label: 'אישור להחזר דלק',
      variant: 'secondary',
      confirmTitle: 'לאשר את האירוע להחזר דלק?',
      confirmBody: () => 'האירוע ייספר בהחזר הדלק. ההקפאה בגלל חריגת קילומטרים תוסר.',
      confirmLabel: 'אישור להחזר דלק',
      loadingLabel: 'מאשר…',
      successToast: 'האירוע אושר להחזר דלק',
      failToast: 'אישור האירוע נכשל. בדקו את החיבור ונסו שוב.',
      visible: (row, viewer) => Boolean(viewer.isAdmin && row.eventId && row.freeze?.frozen_over_60km),
      async apply(row) {
        if (!row.eventId) throw new Error('missing event')
        const result = await approveEventFreeze(row.eventId, 'over_60km')
        if (!result.ok) throw new Error(result.error)
      },
    },
  ],
}

const duplicateEvents: ReportKind = {
  id: 'duplicate_events',
  caseCount: 'groups',
  previewEventOnHover: true,
  title: 'אירועים כפולים',
  includes: 'אירועים עם אותו המתנדב, באותו מקום בחלון זמן של חצי שעה',
  audience: 'admin_and_shift_lead',
  hasDateRange: true,
  hasPeriodPicker: true,
  defaultRecentDays: 90,
  csvFilename: 'אירועים-כפולים.csv',
  columns: [
    { id: 'date', header: 'תאריך', numeric: true },
    { id: 'time', header: 'שעה', numeric: true },
    { id: 'responder', header: 'מתנדב' },
    { id: 'type', header: 'סוג אירוע' },
    { id: 'place', header: 'כביש / מיקום' },
    { id: 'police', header: 'מספר אירוע', numeric: true },
  ],
  async load(inputs) {
    const range = requireRange(inputs)
    if (!range) return []
    const clusters = await fetchDuplicateClusters(range.from, range.to)
    return clusters.flatMap((cluster) =>
      cluster.members.map(
        (member): ReportTableRow => ({
          id: `${cluster.id}:${member.event_id}:${member.responder_id}`,
          eventId: member.event_id,
          groupKey: cluster.id,
          groupLabel: `${formatDate(cluster.event_date)} · ${cluster.sizeLabel}`,
          freeze: eventFreezeFlagsFromRow(member),
          values: [
            formatDate(member.event_date),
            formatTime(member.started_at) ?? '—',
            person(member.full_name, member.callsign),
            eventType(member.event_type_name, member.is_cancelled),
            place(member.road_name, member.location),
            member.police_event_id ?? '—',
          ],
        }),
      ),
    )
  },
  commands: [
    {
      id: 'approve_duplicate',
      label: 'אישור האירוע',
      variant: 'secondary',
      confirmTitle: 'לאשר את האירוע?',
      confirmBody: () => 'ההקפאה בגלל חשד לאירוע כפול תוסר, והאירוע ייספר בהחזר הדלק אם אינו מוקפא מסיבה אחרת.',
      confirmLabel: 'אישור האירוע',
      loadingLabel: 'מאשר…',
      successToast: 'האירוע אושר',
      failToast: 'אישור האירוע נכשל. בדקו את החיבור ונסו שוב.',
      visible: (row, viewer) =>
        Boolean(viewer.isAdmin && row.eventId && row.freeze?.frozen_suspicious_duplicate),
      async apply(row) {
        if (!row.eventId) throw new Error('missing event')
        const result = await approveEventFreeze(row.eventId, 'suspicious_duplicate')
        if (!result.ok) throw new Error(result.error)
      },
    },
    {
      id: 'delete_duplicate',
      label: 'מחיקה',
      variant: 'destructive',
      confirmTitle: 'למחוק את האירוע?',
      confirmBody: () => eventDeleteConfirmBody(1),
      confirmLabel: 'מחיקה',
      loadingLabel: 'מוחק…',
      successToast: 'האירוע נמחק',
      failToast: 'מחיקת האירוע נכשלה. בדקו את החיבור ונסו שוב.',
      visible: (row, viewer) => Boolean(viewer.isAdmin && row.eventId),
      async apply(row) {
        if (!row.eventId) throw new Error('missing event')
        const result = await deleteEvent(row.eventId)
        if (!result.ok) throw new Error(result.error)
      },
    },
  ],
}

const activitySummary: ReportKind = {
  id: 'activity_summary',
  title: 'סיכום פעילות',
  includes: 'אירועים, ק״מ ופעילות אחרונה, מקובצים לפי מתנדב, כביש, שלוחה, סוג אירוע או אחמ״ש',
  audience: 'admin_and_shift_lead',
  hasDateRange: true,
  hasPeriodPicker: true,
  searchPlaceholder: 'חיפוש בדוח',
  csvFilename: 'סיכום-פעילות.csv',
  columns: summaryColumns(DEFAULT_SUMMARY_GROUP),
  grouping: {
    options: SUMMARY_GROUP_OPTIONS,
    defaultValue: DEFAULT_SUMMARY_GROUP,
    columnsFor: summaryColumns,
    sortRows: sortSummaryTableRows,
    totalsValues: summaryTotalsFromTable,
    toCsv: summaryCsvFromTable,
    detailColumns: eventsByResponder.columns,
    async loadDetail(row, group, range) {
      if (!row.summaryRow) return []
      const events = await loadSummaryDetailRows(range, group, row.summaryRow)
      return events.map(eventsByResponderTableRow)
    },
  },
  async load(inputs) {
    const range = requireRange(inputs)
    if (!range) return []
    const group = inputs.group ?? DEFAULT_SUMMARY_GROUP
    const rows = await loadActivitySummary(range.from, range.to, group)
    return summaryRowsToTable(rows, group, range)
  },
}

const inactiveMembers: ReportKind = {
  id: 'inactive_members',
  title: 'מתנדבים לא פעילים',
  includes: 'מתנדבים פעילים שלא התחברו ולא השתמשו במערכת במשך מספר הימים שנבחר, ומי שמעולם לא התחבר',
  audience: 'admin_and_shift_lead',
  hasDateRange: false,
  searchPlaceholder: 'שם, כינוי או טלפון',
  csvFilename: 'מתנדבים-לא-פעילים.csv',
  columns: [
    { id: 'member', header: 'מתנדב' },
    { id: 'phone', header: 'טלפון', numeric: true },
    { id: 'last_seen', header: 'נראה לאחרונה', numeric: true },
    { id: 'last_sign_in', header: 'כניסה אחרונה', numeric: true },
    { id: 'last_active', header: 'פעילות אחרונה', numeric: true },
  ],
  daysInput: {
    label: 'ימים ללא פעילות',
    defaultValue: DEFAULT_INACTIVE_DAYS,
    isValid: isValidInactiveDays,
    errorText: 'יש להזין מספר שלם בין 1 ל־365',
  },
  async load(inputs) {
    const days = inputs.days ?? DEFAULT_INACTIVE_DAYS
    if (!isValidInactiveDays(days)) return []
    const members = await loadInactiveMembers(days)
    return members.map((member): ReportTableRow => {
        const name = person(member.full_name, member.callsign)
        return {
          id: member.user_id,
          searchText: [name, member.phone ?? ''].join(' '),
          values: [
            name,
            member.phone ?? '—',
            lastSeenLabel(member),
            member.last_sign_in_at ? formatDate(member.last_sign_in_at) : NEVER_SIGNED_IN_LABEL,
            member.last_active_at ? formatDate(member.last_active_at) : '—',
          ],
        }
      })
  },
}

export const REPORT_KINDS: ReportKind[] = [
  openDocumentation,
  eventsByResponder,
  kmDiscrepancy,
  kmExceptions,
  duplicateEvents,
  activitySummary,
  inactiveMembers,
]

export function reportKindById(id: string): ReportKind | undefined {
  return REPORT_KINDS.find((kind) => kind.id === id)
}
