/**
 * ניידת במקום — optional short text on an event opened during a live shift.
 * The cap matches אוק - כינוי (`patrol_callsign_prefix`), the other short
 * free-text field on an event.
 */
export const ON_SITE_PATROL_LABEL = 'ניידת במקום'
export const ON_SITE_PATROL_MAX_LENGTH = 16

/** What the field shows while typing. Does not trim, so a space can be typed. */
export function onSitePatrolForInput(raw: string): string {
  return raw.slice(0, ON_SITE_PATROL_MAX_LENGTH)
}

/**
 * What is stored. Blank and whitespace-only are empty (the field is optional).
 * Anything longer than the cap is cut, the same way the input cuts it.
 */
export function onSitePatrolForSave(raw: string | null | undefined): string {
  return onSitePatrolForInput((raw ?? '').trim()).trim()
}

/** The events select still works before the column exists. */
export function isMissingOnSitePatrolColumn(error: {
  code?: string
  message?: string
} | null): boolean {
  const message = error?.message ?? ''
  if (!/on_site_patrol/i.test(message)) return false
  return error?.code === '42703' || error?.code === 'PGRST204' || /column/i.test(message)
}

/**
 * A save that sends the new argument fails on the function from before this
 * field. A blank value can be retried without the argument. A typed value
 * cannot: dropping it would save the rest and lose what was typed.
 */
export function shouldRetryShiftBornSaveWithoutOnSitePatrol(input: {
  code?: string
  message?: string
  onSitePatrol: string
}): boolean {
  if (onSitePatrolForSave(input.onSitePatrol) !== '') return false
  const message = input.message ?? ''
  if (!/on_site_patrol/i.test(message)) return false
  return (
    input.code === 'PGRST202' ||
    /could not find the function|schema cache|does not exist/i.test(message)
  )
}
