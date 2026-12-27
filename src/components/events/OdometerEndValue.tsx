import type { ReactNode } from 'react'
import { odometerEndReading } from '../../lib/odometer'
import type { OdometerUnit } from '../../lib/odometerUnit'

/** End odometer in km, with the responder's trip as `(6 ק״מ סה״כ)` when both readings exist. */
export function odometerEndValue(
  start: number | null | undefined,
  end: number | null | undefined,
  unit: OdometerUnit = 'km',
): ReactNode {
  const parts = odometerEndReading(start, end, unit)
  if (!parts) return undefined
  if (parts.trip == null) return <span className="mono">{parts.end}</span>
  return (
    <>
      <span className="mono">{parts.end}</span>
      {' ('}
      <span className="mono">{parts.trip}</span>
      {' ק״מ סה״כ)'}
    </>
  )
}
