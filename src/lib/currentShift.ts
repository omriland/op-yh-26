import { useCallback, useEffect, useRef, useState } from 'react'
import { CREW_GRACE_HOURS, type ShiftPhase } from './shiftWindow'
import { SHIFT_KIND_LABELS, type ShiftKind } from './shifts'
import { supabase } from './supabase'

export type CurrentShift = {
  id: string
  shift_kind: ShiftKind
  shift_date: string
  starts_at: string
  ends_at: string
  vehicle_type: string
}

export const NEW_EVENT_PRIMARY_TYPES = ['תאונה', 'תקוע', 'נטוש', 'הפוך'] as const

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

const END_TIME_FORMAT = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function formatEndTime(endsAt: string): string {
  return END_TIME_FORMAT.format(new Date(endsAt))
}

function hoursLeftToDocument(endsAt: string, now: Date): number {
  const closesAtMs = new Date(endsAt).getTime() + CREW_GRACE_HOURS * HOUR_MS
  return Math.ceil((closesAtMs - now.getTime()) / HOUR_MS)
}

export function barText(shift: CurrentShift, phase: ShiftPhase, now: Date): string {
  if (phase === 'finishing') {
    return `המשמרת הסתיימה, אפשר להשלים תיעוד · עוד ${hoursLeftToDocument(shift.ends_at, now)} שעות`
  }
  return `במשמרת ${SHIFT_KIND_LABELS[shift.shift_kind]} עכשיו · עד ${formatEndTime(shift.ends_at)}`
}

export function shouldOpenShiftScreen(input: {
  phase: ShiftPhase
  alreadyOpened: boolean
}): boolean {
  return input.phase === 'active' && !input.alreadyOpened
}

export function showBar(input: {
  phase: ShiftPhase
  onShiftScreenOfThisShift: boolean
}): boolean {
  const isOpenPhase = input.phase === 'active' || input.phase === 'finishing'
  return isOpenPhase && !input.onShiftScreenOfThisShift
}

/**
 * Deleting an empty event follows the new-event window: whoever may open events in
 * this shift now (canCreateEvent, from canCreateShiftEvent) may delete an empty one.
 * Outside the window nobody deletes from the screen, leads and admins included.
 * Leads and admins may delete any event inside it; crew only an empty, not-done one.
 */
export function canDeleteShiftEvent(input: {
  canManage: boolean
  canCreateEvent: boolean
  empty: boolean
  done: boolean
}): boolean {
  if (!input.canCreateEvent) return false
  if (input.canManage) return true
  return input.empty && !input.done
}

export function orderEventTypesForNewEvent<T extends { name: string }>(
  types: T[],
): { primary: T[]; more: T[] } {
  const primary: T[] = []
  for (const name of NEW_EVENT_PRIMARY_TYPES) {
    const match = types.find((type) => type.name === name)
    if (match) primary.push(match)
  }
  const more = types.filter((type) => !primary.includes(type))
  return { primary, more }
}

async function fetchCurrentShift(): Promise<CurrentShift | null> {
  const { data, error } = await supabase.rpc('my_current_shift')
  if (error) throw error
  const rows = (data ?? []) as CurrentShift[]
  return rows[0] ?? null
}

/**
 * Loads the signed-in caller's live shift, then again each time the window regains
 * focus. Signing out clears it, so the next account never sees this one's shift.
 * lastKnownShift keeps the shift after the server leaves it out as fully logged: an event
 * of it can still be reopened, and then its bar has to come back.
 */
export function useCurrentShift(signedIn: boolean): {
  currentShift: CurrentShift | null
  lastKnownShift: CurrentShift | null
  reloadCurrentShift: () => void
} {
  const [currentShift, setCurrentShift] = useState<CurrentShift | null>(null)
  const [lastKnownShift, setLastKnownShift] = useState<CurrentShift | null>(null)
  const latestRequest = useRef(0)

  const reloadCurrentShift = useCallback(() => {
    latestRequest.current += 1
    const request = latestRequest.current
    fetchCurrentShift()
      .then((shift) => {
        // A slow older reply must not bring back a bar that a newer one took down.
        if (request !== latestRequest.current) return
        setCurrentShift(shift)
        if (shift) setLastKnownShift(shift)
      })
      .catch(() => {
        // Keep the last known shift: a failed refresh must not hide the bar.
      })
  }, [])

  useEffect(() => {
    if (!signedIn) {
      latestRequest.current += 1
      setCurrentShift(null)
      setLastKnownShift(null)
      return
    }
    reloadCurrentShift()
    window.addEventListener('focus', reloadCurrentShift)
    return () => window.removeEventListener('focus', reloadCurrentShift)
  }, [signedIn, reloadCurrentShift])

  return { currentShift, lastKnownShift, reloadCurrentShift }
}

/** The current time, refreshed every minute so the bar and its phase stay true. */
export function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), MINUTE_MS)
    return () => window.clearInterval(timer)
  }, [])

  return now
}
