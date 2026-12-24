import { DEFAULT_PLATE_TYPE, platePresentation, plateTypeLabel, type PlateType } from '../../lib/plateTypes'

function IsraelFlagMark() {
  return (
    <svg
      className="license-plate__flag"
      viewBox="0 0 22 16"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="22" height="16" fill="var(--plate-band-text)" />
      <rect y="2" width="22" height="2.2" fill="var(--plate-flag)" />
      <rect y="11.8" width="22" height="2.2" fill="var(--plate-flag)" />
      <g fill="none" stroke="var(--plate-flag)" strokeWidth="1">
        <polygon points="11,4.1 14.4,10.1 7.6,10.1" />
        <polygon points="11,11.9 7.6,5.9 14.4,5.9" />
      </g>
    </svg>
  )
}

type LicensePlateProps = {
  plate: string
  /** Yellow civil plate unless told otherwise; profile vehicles are always yellow. */
  type?: PlateType
  /** Default full mark (36px). `sm` is ~20% smaller for dense ledger stacks. */
  size?: 'md' | 'sm'
}

/** Read-only plate mark, drawn as the real plate of its type. */
export function LicensePlate({ plate, type = DEFAULT_PLATE_TYPE, size = 'md' }: LicensePlateProps) {
  const { letters, serial } = platePresentation(type, plate)
  if (!serial) return null

  const isCivil = type === 'yellow'
  return (
    <span
      className={[
        'license-plate',
        `license-plate--${type.replace('_', '-')}`,
        size === 'sm' ? 'license-plate--sm' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      dir={letters ? 'rtl' : 'ltr'}
    >
      {isCivil ? (
        <span className="license-plate__band" aria-hidden="true">
          <IsraelFlagMark />
          <span className="license-plate__il">IL</span>
        </span>
      ) : (
        <span className="visually-hidden">{plateTypeLabel(type)}</span>
      )}
      <span className="license-plate__serial">
        {letters ? (
          <>
            <span className="license-plate__letters">{letters}</span>-
          </>
        ) : null}
        <span dir="ltr">{serial}</span>
      </span>
    </span>
  )
}
