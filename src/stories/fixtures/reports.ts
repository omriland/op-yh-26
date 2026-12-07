// Sample reports, archived reports and feedback cards for Storybook. All text in Hebrew.
import legacySampleRows from '../../lib/reports/__fixtures__/legacyReports.sample.json'
import type { BoardAssignChoice, BoardCardMenuEntry } from '../../lib/feedbackBoard'
import type { EventPreviewSource } from '../../lib/eventPreview'
import type { LegacyReport } from '../../lib/reports/legacyReport'
import type { ReportKind, ReportTableRow, ReportViewer } from '../../lib/reports/types'

export const SAMPLE_REPORT_VIEWER: ReportViewer = { userId: 'story-admin', isAdmin: true }

// Report catalogue ---------------------------------------------------------------

export type CatalogEntry = { id: string; title: string; includes: string }

/** Ids match the icons of ReportCatalogCard, in the order of the real catalogue. */
export const REPORT_CATALOG_ENTRIES: CatalogEntry[] = [
  {
    id: 'open_documentation',
    title: 'אירועים פתוחים לתיעוד',
    includes: 'אירועים שטרם הושלם בהם התיעוד, לפי אחמ״ש ולפי מתנדב.',
  },
  {
    id: 'events_by_responder',
    title: 'אירועים לפי מתנדב',
    includes: 'כל האירועים של מתנדב בטווח תאריכים, עם ק״מ וזמני פעילות.',
  },
  {
    id: 'km_discrepancy',
    title: 'פער קילומטראז׳',
    includes: 'אירועים שבהם הק״מ שדווח שונה ממצבי המונה.',
  },
  {
    id: 'km_exceptions',
    title: 'חריגות ק״מ',
    includes: 'אירועים עם יותר מ־60 ק״מ למתנדב.',
  },
  {
    id: 'duplicate_events',
    title: 'אירועים כפולים',
    includes: 'קבוצות אירועים שנראות כמו אותו אירוע שדווח פעמיים.',
  },
  {
    id: 'fuel_allocate',
    title: 'הקצאת דלק',
    includes: 'חלוקת הדלק לרבעון לפי הק״מ של כל מתנדב.',
  },
  {
    id: 'fuel_usage',
    title: 'צריכת דלק',
    includes: 'סיכום הצריכה לפי רבעון ולפי כלי רכב.',
  },
  {
    id: 'legacy_event_archive',
    title: 'ארכיון דוחות אירוע',
    includes: 'דוחות אירוע מהאתר הישן, לפי אות קריאה, מספר אירוע או מזהה דוח.',
  },
]

// Report runner ------------------------------------------------------------------

export const SAMPLE_REPORT_ROWS: ReportTableRow[] = [
  { id: 'row-1', values: ['2026-11-18', 'נועה כהן · אלפא 2', 'כביש 4 · מחלף גבעת שמואל', '12'] },
  { id: 'row-2', values: ['2026-11-17', 'אבי לוי · אלפא 3', 'כביש 2 · צומת חדרה מזרח', '34'] },
  { id: 'row-3', values: ['2026-11-15', 'תמר אברהם · אלפא 5', 'כביש 6 · מחלף שורק', '9'] },
]

const SAMPLE_REPORT_COLUMNS: ReportKind['columns'] = [
  { id: 'date', header: 'תאריך' },
  { id: 'responder', header: 'מתנדב' },
  { id: 'place', header: 'מיקום' },
  { id: 'km', header: 'ק״מ', numeric: true },
]

function buildReportKind(load: ReportKind['load']): ReportKind {
  return {
    id: 'story_report',
    title: 'אירועים לפי מתנדב',
    includes: 'כל האירועים של מתנדב בטווח תאריכים, עם ק״מ וזמני פעילות.',
    audience: 'admin_and_shift_lead',
    hasDateRange: true,
    searchPlaceholder: 'חיפוש לפי מתנדב או מיקום',
    csvFilename: 'story-report',
    columns: SAMPLE_REPORT_COLUMNS,
    load,
  }
}

export const REPORT_KIND_WITH_ROWS = buildReportKind(async () => SAMPLE_REPORT_ROWS)
export const REPORT_KIND_EMPTY = buildReportKind(async () => [])
export const REPORT_KIND_FAILING = buildReportKind(async () => {
  throw new Error('story: report failed to load')
})
/** Never settles, so the runner stays on its loading skeleton. */
export const REPORT_KIND_LOADING = buildReportKind(() => new Promise<ReportTableRow[]>(() => undefined))

// Event preview card --------------------------------------------------------------

export const SAMPLE_PREVIEW_EVENT: EventPreviewSource = {
  id: 'event-preview',
  event_date: '2026-11-18',
  started_at: '2026-11-18T19:10:00Z',
  ended_at: '2026-11-18T20:40:00Z',
  police_event_id: '2026118451',
  location: 'סמוך למחלף גבעת שמואל',
  is_cancelled: false,
  frozen_over_60km: false,
  frozen_suspicious_duplicate: false,
  district: { name: 'שלוחת המרכז' },
  event_type: { name: 'תאונת דרכים' },
  road: { name: 'כביש 4' },
  shift_lead: { full_name: 'דנה לוי', callsign: 'שלום 5' },
  responders: [
    {
      id: 'preview-noa',
      total_km: 12,
      frozen_over_60km: false,
      frozen_suspicious_duplicate: false,
      profile: { full_name: 'נועה כהן', callsign: 'אלפא 2' },
    },
    {
      id: 'preview-avi',
      total_km: 74,
      frozen_over_60km: true,
      frozen_suspicious_duplicate: false,
      profile: { full_name: 'אבי לוי', callsign: 'אלפא 3' },
    },
  ],
}

export const SAMPLE_PREVIEW_EVENT_NO_RESPONDERS: EventPreviewSource = {
  ...SAMPLE_PREVIEW_EVENT,
  id: 'event-preview-empty',
  responders: [],
}

// Archived (old-site) reports ------------------------------------------------------

/** Three archived reports. The first has damage marks on two cars, the last has none. */
export const LEGACY_REPORTS = legacySampleRows as unknown as LegacyReport[]
export const LEGACY_REPORT_WITH_HITS = LEGACY_REPORTS[0]!
export const LEGACY_REPORT_WITHOUT_HITS = LEGACY_REPORTS[2]!
/** A call sign that matches reports in LEGACY_REPORTS. */
export const LEGACY_SEARCHABLE_CALL_SIGN = LEGACY_REPORT_WITH_HITS.callSign

// Feedback board cards -------------------------------------------------------------

export const BOARD_MENU_ENTRIES: BoardCardMenuEntry[] = [
  { key: 'top', label: 'העברה לראש העמודה', disabled: true },
  { key: 'bottom', label: 'העברה לתחתית העמודה' },
  { key: 'assign', label: 'שיוך' },
  { key: 'assign_me', label: 'שיוך אליי' },
  { key: 'delete', label: 'מחיקה' },
]

export const BOARD_ASSIGN_CHOICES: BoardAssignChoice[] = [
  { id: null, label: 'ללא שיוך', checked: false },
  { id: 'story-super-1', label: 'מיכל אברהם', checked: true },
  { id: 'story-super-2', label: 'יוסי מזרחי', checked: false },
  { id: 'story-super-3', label: 'רונית שמעוני (לא פעיל)', checked: false, disabled: true },
]
