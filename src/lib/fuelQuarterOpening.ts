export interface LegacyBalanceRow {
  responder_id: string
  balance_km: number
  opens_year: number
  opens_quarter: number
}

export interface OpeningBalanceInput {
  year: number
  quarter: number
  previousQuarterLocked: boolean
  previousRemainingByUser: Record<string, number>
  legacyRows: LegacyBalanceRow[]
}

export function isLegacyOpeningQuarter(
  year: number,
  quarter: number,
  legacyRows: LegacyBalanceRow[],
): boolean {
  return legacyRows.some((row) => row.opens_year === year && row.opens_quarter === quarter)
}

/** Opening km per volunteer: previous locked quarter first, else old-system balance, else nothing. */
export function resolveOpeningBalances(input: OpeningBalanceInput): Record<string, number> {
  if (input.previousQuarterLocked) return { ...input.previousRemainingByUser }

  const opening: Record<string, number> = {}
  for (const row of input.legacyRows) {
    if (row.opens_year === input.year && row.opens_quarter === input.quarter) {
      opening[row.responder_id] = row.balance_km
    }
  }
  return opening
}
