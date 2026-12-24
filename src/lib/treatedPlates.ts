import { plateDigits } from './format'
import { resolveCarLogoSlug } from './carLogoMap'
import {
  DEFAULT_PLATE_TYPE,
  cleanPlateInput,
  plateInputError,
  plateLabel,
  plateTypeFrom,
  storedPlateNumber,
  type PlateType,
} from './plateTypes'

export type TreatedPlateDetailsStatus = 'pending' | 'ready' | 'failed'

export type TreatedPlate = {
  plate_type: PlateType
  /** As it reads, with the type's fixed letters: 12-345-67, צ-1234567, CD1234521. */
  plate_number: string
  model: string | null
  color: string | null
  /** Where the vehicle was left — optional short note. */
  left_where: string | null
  /** Raw registry manufacturer (`tozeret_nm`). */
  manufacturer: string | null
  /** Car-logos-dataset slug when mapped. */
  logo_slug: string | null
  /** Client-only: registry lookup progress after commit. Not persisted. */
  details_status: TreatedPlateDetailsStatus
}

/** Shown for a yellow plate. The other types have their own text in plateTypes.ts. */
export const TREATED_PLATE_LENGTH_ERROR = 'יש להזין 5 עד 8 ספרות.'
export const TREATED_PLATE_DUPLICATE_ERROR = 'מספר זה כבר נוסף.'
export const TREATED_PLATE_LEFTOVER_ERROR = 'יש ללחוץ הוספה לשמירת המספר'
export const TREATED_PLATE_DETAILS_MISS_TIP = 'לא הצלחנו לייבא את פרטי הרכב'

/** The vehicle registry only knows yellow plates, so the other types wait for nothing. */
function detailsStatusOnAdd(type: PlateType): TreatedPlateDetailsStatus {
  return type === 'yellow' ? 'pending' : 'ready'
}

export function treatedPlateCaption(
  model: string | null,
  color: string | null,
): string | null {
  const nextModel = model?.trim() ?? ''
  const nextColor = color?.trim() ?? ''
  if (nextModel && nextColor) return `${nextModel} · ${nextColor}`
  if (nextModel) return nextModel
  if (nextColor) return nextColor
  return null
}

/** Model · color · where-left for read-only stacks (skips empty parts). */
export function treatedPlateMeta(plate: {
  model: string | null
  color: string | null
  left_where: string | null
}): string | null {
  const parts = [
    treatedPlateCaption(plate.model, plate.color),
    plate.left_where?.trim() || null,
  ].filter((part): part is string => Boolean(part))
  return parts.length > 0 ? parts.join(' · ') : null
}

export function emptyTreatedPlateFields(): Pick<
  TreatedPlate,
  | 'plate_type'
  | 'model'
  | 'color'
  | 'left_where'
  | 'manufacturer'
  | 'logo_slug'
  | 'details_status'
> {
  return {
    plate_type: DEFAULT_PLATE_TYPE,
    model: null,
    color: null,
    left_where: null,
    manufacturer: null,
    logo_slug: null,
    details_status: 'pending',
  }
}

export function commitTreatedPlate(
  type: PlateType,
  pending: string,
  plates: readonly TreatedPlate[],
): { ok: true; plate: TreatedPlate; plates: TreatedPlate[] } | { ok: false; error: string } {
  const inputError = plateInputError(type, pending)
  if (inputError) return { ok: false, error: inputError }
  const digits = plateDigits(pending)
  if (plates.some((row) => plateDigits(row.plate_number) === digits)) {
    return { ok: false, error: TREATED_PLATE_DUPLICATE_ERROR }
  }
  const plate: TreatedPlate = {
    // Same key order as mapTreatedPlateRows: a device copy and the saved report are
    // compared as text.
    plate_type: type,
    plate_number: storedPlateNumber(type, pending),
    model: null,
    color: null,
    left_where: null,
    manufacturer: null,
    logo_slug: null,
    details_status: detailsStatusOnAdd(type),
  }
  return { ok: true, plate, plates: [...plates, plate] }
}

export function leftoverTreatedPlateError(
  pending: string,
  mode: 'draft' | 'complete',
): string | undefined {
  if (mode !== 'complete') return undefined
  if (!plateDigits(pending)) return undefined
  return TREATED_PLATE_LEFTOVER_ERROR
}

export type SettleTreatedPlatePendingResult =
  | {
      ok: true
      plates: TreatedPlate[]
      pending: string
      committed: TreatedPlate | null
    }
  | { ok: false; error: string }

/** On complete, commit a finished leftover instead of blocking. */
export function settleTreatedPlatePending(
  type: PlateType,
  pending: string,
  plates: readonly TreatedPlate[],
  mode: 'draft' | 'complete',
): SettleTreatedPlatePendingResult {
  if (mode !== 'complete' || !cleanPlateInput(type, pending)) {
    return { ok: true, plates: [...plates], pending, committed: null }
  }
  if (plateInputError(type, pending)) {
    return { ok: false, error: TREATED_PLATE_LEFTOVER_ERROR }
  }
  const result = commitTreatedPlate(type, pending, plates)
  if (!result.ok) return result
  return { ok: true, plates: result.plates, pending: '', committed: result.plate }
}

export function removeTreatedPlate(
  plates: readonly TreatedPlate[],
  plateDigitsKey: string,
): TreatedPlate[] {
  const key = plateDigits(plateDigitsKey)
  return plates.filter((row) => plateDigits(row.plate_number) !== key)
}

export function setTreatedPlateLeftWhere(
  plates: readonly TreatedPlate[],
  plateDigitsKey: string,
  leftWhere: string,
): TreatedPlate[] {
  const key = plateDigits(plateDigitsKey)
  return plates.map((row) =>
    plateDigits(row.plate_number) === key
      ? { ...row, left_where: leftWhere.length > 0 ? leftWhere : null }
      : row,
  )
}

/** A late registry answer must not land on another type that has the same digits. */
function isLookedUpPlate(plate: TreatedPlate, digits: string): boolean {
  return plate.plate_type === 'yellow' && plateDigits(plate.plate_number) === digits
}

export function applyTreatedPlateLookup(
  plates: readonly TreatedPlate[],
  plateDigitsKey: string,
  hit: {
    model: string | null
    color: string | null
    manufacturer: string | null
  },
): TreatedPlate[] {
  const key = plateDigits(plateDigitsKey)
  const manufacturer = hit.manufacturer?.trim() || null
  return plates.map((row) =>
    isLookedUpPlate(row, key)
      ? {
          ...row,
          model: hit.model,
          color: hit.color,
          manufacturer,
          logo_slug: resolveCarLogoSlug(manufacturer),
          details_status: 'ready',
        }
      : row,
  )
}

export function failTreatedPlateLookup(
  plates: readonly TreatedPlate[],
  plateDigitsKey: string,
): TreatedPlate[] {
  const key = plateDigits(plateDigitsKey)
  return plates.map((row) =>
    isLookedUpPlate(row, key) ? { ...row, details_status: 'failed' } : row,
  )
}

/**
 * Tells vehicles of different reports apart: מ-12345 and צ-12345 are two vehicles. Inside
 * one report the digits alone are enough, because the same digits cannot be added twice.
 */
export function treatedVehicleKey(plate: Pick<TreatedPlate, 'plate_type' | 'plate_number'>): string {
  return `${plate.plate_type} ${plateLabel(plate.plate_type, plate.plate_number)}`
}

/**
 * One plate list for a shift-born event.
 *
 * Plates are keyed either to the event (shift-born fill) or to a participation
 * (responder fill) — never both. A shift-born event can hold both kinds because
 * responders log plates from their own fill screen, so the event ledger must read
 * the union or the responder's entry looks like it was never saved.
 */
export function mergeTreatedPlates(
  ...groups: ReadonlyArray<readonly TreatedPlate[]>
): TreatedPlate[] {
  const seen = new Set<string>()
  const merged: TreatedPlate[] = []
  for (const group of groups) {
    for (const plate of group) {
      const key = treatedVehicleKey(plate)
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(plate)
    }
  }
  return merged
}

/**
 * Gives the plates of a device copy saved before types existed their type: the one the
 * saved report has for the same number, else the one the number shows.
 */
export function restoreTreatedPlates(
  plates: ReadonlyArray<Omit<TreatedPlate, 'plate_type'> & { plate_type?: PlateType }>,
  savedPlates: readonly TreatedPlate[],
): TreatedPlate[] {
  return plates.map(({ plate_type: copiedType, ...plate }) => {
    const savedPlate = savedPlates.find((saved) => saved.plate_number === plate.plate_number)
    const plate_type = plateTypeFrom(copiedType ?? savedPlate?.plate_type, plate.plate_number)
    const details_status = plate_type === 'yellow' ? plate.details_status : 'ready'
    return { plate_type, ...plate, details_status }
  })
}

/** Map DB rows (optional sort_order) into TreatedPlate[], ordered. */
export function mapTreatedPlateRows(
  rows: ReadonlyArray<{
    plate_type?: string | null
    plate_number?: string | null
    model?: string | null
    color?: string | null
    left_where?: string | null
    manufacturer?: string | null
    logo_slug?: string | null
    sort_order?: number | null
  }> | null | undefined,
): TreatedPlate[] {
  return [...(rows ?? [])]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .flatMap((row) => {
      const plate_number = row.plate_number?.trim()
      if (!plate_number) return []
      const left = row.left_where?.trim() || null
      const manufacturer = row.manufacturer?.trim() || null
      const storedSlug = row.logo_slug?.trim() || null
      return [
        {
          plate_type: plateTypeFrom(row.plate_type, plate_number),
          plate_number,
          model: row.model ?? null,
          color: row.color ?? null,
          left_where: left,
          manufacturer,
          logo_slug: storedSlug || resolveCarLogoSlug(manufacturer),
          details_status: 'ready' as const,
        },
      ]
    })
}
