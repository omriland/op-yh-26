import type {
  ConditionField,
  MissingValue,
  SearchCondition,
} from '../../../supabase/functions/_shared/smartSearchConditions.ts'
import type { SmartSearchFilter } from '../../../supabase/functions/_shared/smartSearchFilter.ts'
import { withEventDetail } from './filterEdits.ts'

export const MISSING_LABELS: Record<MissingValue, string> = {
  km: 'ק״מ',
  responders: 'מתנדב',
  police_event_id: 'מספר אירוע',
  times: 'שעות',
  location: 'מיקום',
  photos: 'תמונות',
}
export const ORIGIN_LABELS: Record<string, string> = { shift: 'אירועי משמרת', regular: 'אירועים רגילים' }
export const MINE_LABELS: Record<string, string> = { responder: 'התנדבתי באירוע', lead: 'הייתי אחמ״ש' }
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']

function countLabel(condition: SearchCondition, one: string, many: string): string {
  const [count] = condition.values
  const noun = count === '1' ? `${one} אחד` : `${count} ${many}`
  if (condition.op === 'at_least') return `לפחות ${noun}`
  return condition.op === 'at_most' ? `עד ${noun}` : noun
}

/** What a condition's chip says, in the words of the app. */
export function conditionLabel(condition: SearchCondition): string {
  const { field, values } = condition
  const isNot = condition.op === 'is_not'
  const anyOf = (labels: string[]) => labels.join(' או ')
  const named = (prefix: string, labels: string[]) => `${isNot ? 'לא ' : ''}${prefix}: ${anyOf(labels)}`
  switch (field) {
    case 'mine':
      return isNot ? `לא: ${anyOf(values.map((v) => MINE_LABELS[v]))}` : anyOf(values.map((v) => MINE_LABELS[v]))
    case 'lead':
      return named('אחמ״ש', values)
    case 'responder':
      return named('מתנדב', values)
    case 'origin':
      return isNot ? `בלי ${anyOf(values.map((v) => ORIGIN_LABELS[v]))}` : anyOf(values.map((v) => ORIGIN_LABELS[v]))
    case 'vehicle_kind':
      return named('סוג רכב', values)
    case 'event_type':
      return named('סוג אירוע', values)
    case 'district':
      return named('מחוז', values)
    case 'vehicle_count':
      return countLabel(condition, 'רכב', 'רכבים')
    case 'responder_count':
      return countLabel(condition, 'מתנדב', 'מתנדבים')
    case 'km':
      return countLabel(condition, 'ק״מ', 'ק״מ')
    case 'missing':
      return `${isNot ? 'יש' : 'חסר'}: ${anyOf(values.map((v) => MISSING_LABELS[v as MissingValue]))}`
    case 'cancelled':
      return isNot ? 'לא מבוטלים' : 'מבוטלים בלבד'
    case 'weekday':
      return `${isNot ? 'לא ביום' : 'ביום'} ${anyOf(values.map((v) => WEEKDAYS[Number(v)]))}`
    case 'hours':
      return `${isNot ? 'לא ' : ''}בין ${values[0]} ל־${values[1]}`
    case 'words':
      return `${isNot ? 'בלי המילים' : 'עם המילים'}: ${values.join(', ')}`
  }
}

/** The value a menu shows as chosen: the one value of a plain "is" condition on this field. */
export function chosenValue(filter: SmartSearchFilter, field: ConditionField): string | undefined {
  const condition = filter.conditions?.find((c) => c.field === field && c.op === 'is')
  return condition?.values.length === 1 ? condition.values[0] : undefined
}

/** Adds a condition picked from the menu, in place of an earlier plain one on the same field and of a "not" on the same value. */
export function withConditionValue(filter: SmartSearchFilter, field: ConditionField, value: string): SmartSearchFilter {
  const others = (filter.conditions ?? [])
    .filter((c) => c.field !== field || c.op !== 'is')
    .map((c) => (c.field === field ? { ...c, values: c.values.filter((v) => v !== value) } : c))
    .filter((c) => c.values.length > 0)
  return withEventDetail(filter, { conditions: [...others, { field, op: 'is', values: [value] }] })
}

/** Changes the value of one chip. Its "not", and the other chips, stay as they are. */
export function withEditedCondition(filter: SmartSearchFilter, index: number, value: string): SmartSearchFilter {
  const conditions = (filter.conditions ?? []).map((c, i) => (i === index ? { ...c, values: [value] } : c))
  return { ...filter, conditions }
}

export function withoutCondition(filter: SmartSearchFilter, index: number): SmartSearchFilter {
  const conditions = (filter.conditions ?? []).filter((_, i) => i !== index)
  const next = { ...filter, conditions }
  if (conditions.length === 0) delete (next as SmartSearchFilter).conditions
  return next
}

/** ק״מ is a lead's field, so a volunteer's search cannot ask about it. */
export function asksAboutKm(condition: SearchCondition): boolean {
  return condition.field === 'km' || (condition.field === 'missing' && condition.values.includes('km'))
}

/** The conditions with every mention of ק״מ taken out; the rest of a "missing" condition stays. */
export function conditionsWithoutKm(conditions: SearchCondition[]): SearchCondition[] {
  return conditions
    .filter((condition) => condition.field !== 'km')
    .map((condition) =>
      condition.field === 'missing'
        ? { ...condition, values: condition.values.filter((value) => value !== 'km') }
        : condition,
    )
    .filter((condition) => condition.values.length > 0)
}
