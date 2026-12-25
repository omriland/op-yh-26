/**
 * Conditions on events, on top of the plain filter keys: my own part in the event, other
 * people's parts, the vehicles, what the report misses. A search holds all of them; inside
 * one condition any of its values is enough, and is_not turns the condition around.
 * app_search_condition_events (SQL) applies the same fields.
 */
export type ConditionField =
  | 'mine'
  | 'lead'
  | 'responder'
  | 'origin'
  | 'vehicle_kind'
  | 'vehicle_count'
  | 'responder_count'
  | 'km'
  | 'missing'
  | 'event_type'
  | 'district'
  | 'cancelled'
  | 'weekday'
  | 'hours'
  | 'words'
export type ConditionOp = 'is' | 'is_not' | 'exactly' | 'at_least' | 'at_most'
export type SearchCondition = { field: ConditionField; op: ConditionOp; values: string[] }

export type ConditionVocab = { eventTypes: readonly string[]; districts: readonly string[]; vehicleKinds: readonly string[] }

export const MISSING_VALUES = ['km', 'responders', 'police_event_id', 'times', 'location', 'photos'] as const
export type MissingValue = (typeof MISSING_VALUES)[number]

const NUMBER_FIELDS: readonly ConditionField[] = ['vehicle_count', 'responder_count', 'km']
const NAME_FIELDS: readonly ConditionField[] = ['lead', 'responder', 'words']
const FIXED_VALUES: Partial<Record<ConditionField, readonly string[]>> = {
  mine: ['responder', 'lead'],
  origin: ['shift', 'regular'],
  missing: MISSING_VALUES,
  cancelled: ['yes'],
  weekday: ['0', '1', '2', '3', '4', '5', '6'],
}
export const CONDITION_FIELDS: readonly ConditionField[] = [
  'mine', 'lead', 'responder', 'origin', 'vehicle_kind', 'vehicle_count', 'responder_count', 'km', 'missing',
  'event_type', 'district', 'cancelled', 'weekday', 'hours', 'words',
]
export const CONDITION_OPS: readonly ConditionOp[] = ['is', 'is_not', 'exactly', 'at_least', 'at_most']

export const MAX_CONDITIONS = 8
const MAX_VALUES = 20
const MAX_VALUE_CHARS = 100
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/
const NUMBER = /^\d{1,5}(\.\d{1,2})?$/

function allowedValues(field: ConditionField, vocab: ConditionVocab): readonly string[] | null {
  if (field === 'vehicle_kind') return vocab.vehicleKinds
  if (field === 'event_type') return vocab.eventTypes
  if (field === 'district') return vocab.districts
  return FIXED_VALUES[field] ?? null
}

function cleanValues(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const texts = raw.filter((v): v is string => typeof v === 'string').map((v) => v.trim().slice(0, MAX_VALUE_CHARS))
  return [...new Set(texts.filter(Boolean))].slice(0, MAX_VALUES)
}

function cleanCondition(raw: unknown, vocab: ConditionVocab): SearchCondition | null {
  const { field, op, values: rawValues } = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (!CONDITION_FIELDS.includes(field as ConditionField) || !CONDITION_OPS.includes(op as ConditionOp)) return null
  const condition = { field: field as ConditionField, op: op as ConditionOp, values: cleanValues(rawValues) }
  const isCount = condition.op !== 'is' && condition.op !== 'is_not'

  if (NUMBER_FIELDS.includes(condition.field)) {
    const number = condition.values.find((v) => NUMBER.test(v))
    if (!number || condition.op === 'is_not') return null
    return { ...condition, op: isCount ? condition.op : 'exactly', values: [number] }
  }
  if (isCount) return null
  if (condition.field === 'hours') {
    const isRange = condition.values.length === 2 && condition.values.every((v) => HOUR.test(v))
    return isRange ? condition : null
  }
  if (!NAME_FIELDS.includes(condition.field)) {
    const allowed = allowedValues(condition.field, vocab) ?? []
    condition.values = condition.values.filter((v) => allowed.includes(v))
  }
  return condition.values.length > 0 ? condition : null
}

/** Untrusted input to conditions. One that is not fully understood is dropped, never guessed. */
export function validateConditions(raw: unknown, vocab: ConditionVocab): SearchCondition[] {
  if (!Array.isArray(raw)) return []
  const kept = raw.map((c) => cleanCondition(c, vocab)).filter((c): c is SearchCondition => c !== null)
  const unique = new Map(kept.map((c) => [JSON.stringify(c), c]))
  return [...unique.values()].slice(0, MAX_CONDITIONS)
}

/** The conditions part of the parser's structured output. No unions and no optional keys. */
export function conditionsJsonSchema(): Record<string, unknown> {
  return {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        field: { type: 'string', enum: [...CONDITION_FIELDS] },
        op: { type: 'string', enum: [...CONDITION_OPS] },
        values: { type: 'array', items: { type: 'string' } },
      },
      required: ['field', 'op', 'values'],
      additionalProperties: false,
    },
  }
}
