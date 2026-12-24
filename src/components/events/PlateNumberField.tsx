import { useId, type KeyboardEvent } from 'react'
import {
  cleanPlateInput,
  plateAllowsLetters,
  plateFixedLetters,
  type PlateType,
} from '../../lib/plateTypes'
import { FieldLabel } from '../ui/FieldLabel'

type PlateNumberFieldProps = {
  type: PlateType
  value: string
  error?: string
  onChange: (value: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
}

/** Number of the chosen plate type. Its fixed letters sit before the digits, not typed. */
export function PlateNumberField({
  type,
  value,
  error,
  onChange,
  onKeyDown,
}: PlateNumberFieldProps) {
  const fieldId = useId()
  const letters = plateFixedLetters(type)
  const lettersId = `${fieldId}-letters`
  const errorId = `${fieldId}-error`
  const describedBy = [letters ? lettersId : null, error ? errorId : null].filter(Boolean).join(' ')

  return (
    <div className="field">
      <FieldLabel htmlFor={fieldId}>מספר לוחית</FieldLabel>
      <div className="field__control" dir={letters ? 'rtl' : 'ltr'}>
        {letters ? (
          <span id={lettersId} className="plate-number-field__letters">
            {letters}-
          </span>
        ) : null}
        <input
          id={fieldId}
          className={[
            'field__input',
            'field__input--numeric',
            `plate-number-field__input--${type}`,
            letters ? 'plate-number-field__input--lettered' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          type="text"
          dir="ltr"
          inputMode={plateAllowsLetters(type) ? 'text' : 'numeric'}
          autoComplete="off"
          placeholder={type === 'yellow' ? 'xx-xxx-xx' : undefined}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => onChange(cleanPlateInput(type, event.target.value))}
          onKeyDown={onKeyDown}
        />
      </div>
      {error ? (
        <p id={errorId} className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
