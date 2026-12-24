/**
 * The license plate types a treated vehicle can have: what may be typed for each one,
 * how it is saved and how it reads. The database keeps the same rules in
 * supabase/migrations/20261224120000_treated_plate_types.sql.
 */
import { digitsOnly, formatPlate } from './format'

export type PlateType =
  | 'yellow'
  | 'military'
  | 'police'
  | 'military_police'
  | 'embassy'
  | 'engineering'

type PlateTypeRule = {
  label: string
  /** Fixed letters in front of the digits; empty when the type has none. */
  letters: string
  allowsLetters: boolean
  minLength: number
  maxLength: number
  lengthError: string
}

const THREE_TO_EIGHT_DIGITS = {
  allowsLetters: false,
  minLength: 3,
  maxLength: 8,
  lengthError: 'יש להזין 3 עד 8 ספרות.',
}

const PLATE_TYPE_RULES: Record<PlateType, PlateTypeRule> = {
  yellow: {
    label: 'לוחית צהובה',
    letters: '',
    allowsLetters: false,
    minLength: 5,
    maxLength: 8,
    lengthError: 'יש להזין 5 עד 8 ספרות.',
  },
  military: { label: 'רכב צבאי', letters: 'צ', ...THREE_TO_EIGHT_DIGITS },
  police: { label: 'רכב משטרה', letters: 'מ', ...THREE_TO_EIGHT_DIGITS },
  military_police: { label: 'רכב משטרה צבאית', letters: 'מצ', ...THREE_TO_EIGHT_DIGITS },
  embassy: {
    label: 'רכב שגרירות',
    letters: '',
    allowsLetters: true,
    minLength: 1,
    maxLength: 11,
    lengthError: 'יש להזין עד 11 אותיות ומספרים.',
  },
  engineering: { label: 'צמ״ה', letters: '', ...THREE_TO_EIGHT_DIGITS },
}

const PLATE_TYPES = Object.keys(PLATE_TYPE_RULES) as PlateType[]

export const DEFAULT_PLATE_TYPE: PlateType = 'yellow'

export const PLATE_TYPE_OPTIONS = PLATE_TYPES.map((type) => ({
  value: type,
  label: PLATE_TYPE_RULES[type].label,
}))

const EMBASSY_DIGIT_ERROR = 'יש להזין לפחות ספרה אחת.'

export function isPlateType(value: unknown): value is PlateType {
  return PLATE_TYPES.some((type) => type === value)
}

export function plateTypeLabel(type: PlateType): string {
  return PLATE_TYPE_RULES[type].label
}

export function plateFixedLetters(type: PlateType): string {
  return PLATE_TYPE_RULES[type].letters
}

export function plateAllowsLetters(type: PlateType): boolean {
  return PLATE_TYPE_RULES[type].allowsLetters
}

function withoutSeparators(type: PlateType, raw: string): string {
  if (!PLATE_TYPE_RULES[type].allowsLetters) return digitsOnly(raw)
  return raw.replace(/[^0-9A-Za-zא-ת]/g, '').toUpperCase()
}

/** What the number field keeps of the typed or pasted text. */
export function cleanPlateInput(type: PlateType, raw: string): string {
  return withoutSeparators(type, raw).slice(0, PLATE_TYPE_RULES[type].maxLength)
}

export function plateInputError(type: PlateType, raw: string): string | null {
  const rule = PLATE_TYPE_RULES[type]
  const value = withoutSeparators(type, raw)
  if (value.length < rule.minLength || value.length > rule.maxLength) return rule.lengthError
  if (!digitsOnly(value)) return EMBASSY_DIGIT_ERROR
  return null
}

/** The number as it is saved, with the type's fixed letters and dashes. */
export function storedPlateNumber(type: PlateType, raw: string): string {
  const value = withoutSeparators(type, raw)
  if (type === 'yellow') return formatPlate(value)
  const letters = plateFixedLetters(type)
  return letters ? `${letters}-${value}` : value
}

function plateTypeFromLetters(plateNumber: string): PlateType {
  const [, letters] = plateNumber.match(/^(צ|מ|מצ)-\d{3,8}$/) ?? []
  const lettered = PLATE_TYPES.find((type) => letters && plateFixedLetters(type) === letters)
  if (lettered) return lettered
  const readsAsEmbassy =
    /^[0-9A-Zא-ת]{1,11}$/.test(plateNumber) &&
    /[A-Zא-ת]/.test(plateNumber) &&
    /\d/.test(plateNumber)
  return readsAsEmbassy ? 'embassy' : DEFAULT_PLATE_TYPE
}

/** The saved type, or the one the number shows when none was saved with it. */
export function plateTypeFrom(savedType: unknown, plateNumber: string): PlateType {
  return isPlateType(savedType) ? savedType : plateTypeFromLetters(plateNumber.trim())
}

/** A saved number split for drawing: the fixed letters, then the rest. */
export function platePresentation(
  type: PlateType,
  plateNumber: string,
): { letters: string; serial: string } {
  if (type === 'yellow') return { letters: '', serial: formatPlate(plateNumber) }
  const letters = plateFixedLetters(type)
  return { letters, serial: letters ? digitsOnly(plateNumber) : plateNumber }
}

/** A saved number as plain text, for exports and screen readers. */
export function plateLabel(type: PlateType, plateNumber: string): string {
  const { letters, serial } = platePresentation(type, plateNumber)
  return letters ? `${letters}-${serial}` : serial
}
