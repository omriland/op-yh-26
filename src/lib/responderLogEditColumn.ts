import { supabase } from './supabase'

/**
 * `finalized_at` arrives with the log-edit-window migration. PostgREST fails
 * the whole query when the column is missing, so selects that want it go
 * through this token until the migration is live.
 */
export const RESPONDER_FINALIZED_AT_FIELD = '__responder_finalized_at__'

const COLUMN = 'finalized_at,'
const UNDEFINED_COLUMN = '42703'

let probe: Promise<boolean> | null = null

async function detect(): Promise<boolean> {
  const { error } = await supabase.from('event_responders').select('finalized_at').limit(1)
  return error?.code !== UNDEFINED_COLUMN
}

export function hasResponderFinalizedAt(): Promise<boolean> {
  probe ??= detect()
  return probe
}

export async function withFinalizedAt(select: string): Promise<string> {
  const column = (await hasResponderFinalizedAt()) ? COLUMN : ''
  return select.split(RESPONDER_FINALIZED_AT_FIELD).join(column)
}
