/**
 * The closed lists a report may ask from: what is counted, how it is divided, which conditions
 * narrow it and which columns a list has. The model picks from these names, the validator refuses
 * the rest, and report_facts / report_cells (SQL) compute the same names.
 */
export type ReportSource = 'events' | 'shifts' | 'media'

/** The first day of real data. A comparison never reaches before it. */
export const REPORT_DATA_START = '2026-10-29'

export const SOURCE_LABELS: Record<ReportSource, string> = {
  events: 'אירועים',
  shifts: 'משמרות',
  media: 'תמונות וסרטונים',
}

/** `adds`: the parts of a split sum to the whole, so they may be stacked. */
export type MeasureDefinition = { label: string; source: ReportSource; adds: boolean }

export const MEASURES = {
  events: { label: 'אירועים', source: 'events', adds: true },
  shift_events: { label: 'אירועי משמרת', source: 'events', adds: true },
  open: { label: 'לא תועדו עד הסוף', source: 'events', adds: true },
  cancelled: { label: 'אירועים שבוטלו', source: 'events', adds: true },
  without_media: { label: 'אירועים בלי תמונות', source: 'events', adds: true },
  vehicles: { label: 'רכבים שטופלו', source: 'events', adds: true },
  event_km: { label: 'ק״מ לאירועים', source: 'events', adds: true },
  volunteers: { label: 'מתנדבים שיצאו', source: 'events', adds: false },
  avg_minutes: { label: 'דקות בממוצע לאירוע', source: 'events', adds: false },
  shifts: { label: 'משמרות', source: 'shifts', adds: true },
  shift_hours: { label: 'שעות משמרת שנרשמו', source: 'shifts', adds: true },
  shift_km: { label: 'ק״מ במשמרות', source: 'shifts', adds: true },
  events_per_shift: { label: 'אירועים בממוצע למשמרת', source: 'shifts', adds: false },
  media: { label: 'תמונות וסרטונים', source: 'media', adds: true },
  photos: { label: 'תמונות', source: 'media', adds: true },
  videos: { label: 'סרטונים', source: 'media', adds: true },
} as const satisfies Record<string, MeasureDefinition>
export type MeasureId = keyof typeof MEASURES

const EVERYWHERE = ['events', 'shifts', 'media'] as const
const ABOUT_EVENTS = ['events', 'media'] as const

/**
 * `time`: one row per period, also when nothing happened. `order`: the fixed order of the keys.
 * `labels`: how a key is shown; a key without one is already a name. `people`: the key belongs
 * to a person, and one record may have several.
 */
export type DimensionDefinition = {
  label: string
  sources: readonly ReportSource[]
  time?: boolean
  people?: boolean
  order?: readonly string[]
  labels?: Readonly<Record<string, string>>
}

export const WEEKDAY_LABELS = { '0': 'ראשון', '1': 'שני', '2': 'שלישי', '3': 'רביעי', '4': 'חמישי', '5': 'שישי', '6': 'שבת' }
export const ROLE_LABELS = { admin: 'מנהל', shift_manager: 'מנהל משמרות', shift_lead: 'אחמ״ש', responder: 'מתנדב' }
export const ORIGIN_LABELS = { regular: 'אירועים רגילים', shift: 'אירועי משמרת' }
export const EVENT_STATUS_LABELS = { done: 'הושלם', open: 'ממתין לתיעוד', cancelled: 'בוטל' }
export const SHIFT_KIND_LABELS = { morning: 'בוקר', midday: 'צהריים', reinforcement: 'תגבור', escort: 'ליווי', other: 'אחר' }
export const SHIFT_VEHICLE_LABELS = { patrol_north: 'ניידת צפון', patrol_center: 'ניידת מרכז', personal: 'רכב פרטי' }
export const TAKEN_WHEN_LABELS = { before_treatment: 'לפני הטיפול', during_after_treatment: 'במהלך הטיפול או אחריו' }
const PART_OF_DAY_LABELS = { night: 'לילה 0 עד 6', morning: 'בוקר 6 עד 12', noon: 'צהריים 12 עד 18', evening: 'ערב 18 עד 24' }
const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'))
const HOUR_LABELS = Object.fromEntries(HOURS.map((hour) => [hour, `${hour}:00`]))

export const DIMENSIONS = {
  day: { label: 'יום', sources: EVERYWHERE, time: true },
  week: { label: 'שבוע', sources: EVERYWHERE, time: true },
  month: { label: 'חודש', sources: EVERYWHERE, time: true },
  weekday: { label: 'יום בשבוע', sources: EVERYWHERE, order: Object.keys(WEEKDAY_LABELS), labels: WEEKDAY_LABELS },
  hour: { label: 'שעה', sources: EVERYWHERE, order: HOURS, labels: HOUR_LABELS },
  part_of_day: { label: 'חלק ביום', sources: EVERYWHERE, order: Object.keys(PART_OF_DAY_LABELS), labels: PART_OF_DAY_LABELS },
  responder: { label: 'מתנדב', sources: EVERYWHERE, people: true },
  lead: { label: 'אחמ״ש', sources: EVERYWHERE },
  role: { label: 'הרשאה', sources: EVERYWHERE, people: true, labels: ROLE_LABELS },
  district: { label: 'שלוחה', sources: ABOUT_EVENTS },
  road: { label: 'כביש', sources: ABOUT_EVENTS },
  type: { label: 'סוג אירוע', sources: ABOUT_EVENTS },
  origin: { label: 'אירוע רגיל או משמרת', sources: ABOUT_EVENTS, labels: ORIGIN_LABELS },
  vehicle_kind: { label: 'סוג רכב', sources: ABOUT_EVENTS },
  status: { label: 'מצב תיעוד', sources: ABOUT_EVENTS, labels: EVENT_STATUS_LABELS },
  shift_kind: { label: 'סוג משמרת', sources: EVERYWHERE, labels: SHIFT_KIND_LABELS },
  shift_vehicle: { label: 'רכב המשמרת', sources: EVERYWHERE, labels: SHIFT_VEHICLE_LABELS },
  taken_when: { label: 'מתי צולם', sources: ['media'], labels: TAKEN_WHEN_LABELS },
} as const satisfies Record<string, DimensionDefinition>
export type DimensionId = keyof typeof DIMENSIONS

export type FilterDefinition = { label: string; sources: readonly ReportSource[]; values?: readonly string[] }

/** `values`: the closed list of values. type, district and vehicle_kind take theirs from the system. */
export const FILTERS = {
  type: { label: 'סוג אירוע', sources: ABOUT_EVENTS },
  district: { label: 'שלוחה', sources: ABOUT_EVENTS },
  road: { label: 'כביש', sources: ABOUT_EVENTS },
  vehicle_kind: { label: 'סוג רכב', sources: ABOUT_EVENTS },
  origin: { label: 'מקור', sources: ABOUT_EVENTS, values: Object.keys(ORIGIN_LABELS) },
  missing: { label: 'חסר', sources: ABOUT_EVENTS, values: ['documentation', 'media'] },
  cancelled: { label: 'בוטל', sources: ABOUT_EVENTS, values: ['yes'] },
  shift_kind: { label: 'סוג משמרת', sources: EVERYWHERE, values: Object.keys(SHIFT_KIND_LABELS) },
  shift_vehicle: { label: 'רכב המשמרת', sources: EVERYWHERE, values: Object.keys(SHIFT_VEHICLE_LABELS) },
  lead: { label: 'אחמ״ש', sources: EVERYWHERE },
  responder: { label: 'מתנדב', sources: EVERYWHERE },
  person: { label: 'אדם', sources: EVERYWHERE },
  role: { label: 'הרשאה', sources: EVERYWHERE, values: Object.keys(ROLE_LABELS) },
  weekday: { label: 'יום', sources: EVERYWHERE, values: Object.keys(WEEKDAY_LABELS) },
  hours: { label: 'שעות', sources: EVERYWHERE },
} as const satisfies Record<string, FilterDefinition>
export type FilterField = keyof typeof FILTERS

/** The columns of a list of records. The keys are the fields report_records returns. */
export const COLUMNS = {
  events: {
    date: 'תאריך', time: 'שעה', number: 'מספר אירוע', type: 'סוג', road: 'כביש', location: 'מיקום', district: 'שלוחה',
    lead: 'אחמ״ש', people: 'מתנדבים', km: 'ק״מ', vehicles: 'רכבים', media: 'תמונות', origin: 'מקור', status: 'מצב תיעוד',
  },
  shifts: {
    date: 'תאריך', time: 'התחלה', hours: 'שעות', kind: 'סוג משמרת', vehicle: 'רכב', lead: 'אחמ״ש', people: 'צוות',
    events: 'אירועים', km: 'ק״מ',
  },
  media: {
    date: 'תאריך האירוע', number: 'מספר אירוע', type: 'סוג האירוע', road: 'כביש', district: 'שלוחה', people: 'מי העלה',
    role: 'הרשאה', kind: 'תמונה או סרטון', taken_when: 'מתי צולם',
  },
} as const satisfies Record<ReportSource, Record<string, string>>

export const PERIODS = {
  today: 'היום',
  yesterday: 'אתמול',
  this_week: 'השבוע',
  last_week: 'שבוע שעבר',
  this_month: 'החודש',
  last_month: 'חודש שעבר',
  last_7_days: '7 הימים האחרונים',
  last_30_days: '30 הימים האחרונים',
  this_year: 'השנה',
} as const
export type Period = keyof typeof PERIODS

/** True only for a key written in the list itself, not one every object has. */
export function isIn<T extends object>(list: T, key: unknown): key is keyof T & string {
  return typeof key === 'string' && Object.hasOwn(list, key)
}

export function measureFits(measure: MeasureId, dimension: DimensionId): boolean {
  return (DIMENSIONS[dimension].sources as readonly ReportSource[]).includes(MEASURES[measure].source)
}
