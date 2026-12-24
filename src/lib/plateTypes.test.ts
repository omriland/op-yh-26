import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PLATE_TYPE,
  PLATE_TYPE_OPTIONS,
  cleanPlateInput,
  plateInputError,
  plateLabel,
  platePresentation,
  plateTypeFrom,
  storedPlateNumber,
} from './plateTypes'

const THREE_TO_EIGHT = 'יש להזין 3 עד 8 ספרות.'
const FIVE_TO_EIGHT = 'יש להזין 5 עד 8 ספרות.'

describe('PLATE_TYPE_OPTIONS', () => {
  it('lists the six types with the yellow plate first and chosen by default', () => {
    expect(PLATE_TYPE_OPTIONS).toEqual([
      { value: 'yellow', label: 'לוחית צהובה' },
      { value: 'military', label: 'רכב צבאי' },
      { value: 'police', label: 'רכב משטרה' },
      { value: 'military_police', label: 'רכב משטרה צבאית' },
      { value: 'embassy', label: 'רכב שגרירות' },
      { value: 'engineering', label: 'צמ״ה' },
    ])
    expect(DEFAULT_PLATE_TYPE).toBe('yellow')
  })
})

describe('cleanPlateInput', () => {
  it.each(['yellow', 'military', 'police', 'military_police', 'engineering'] as const)(
    'keeps only digits, eight at most, for %s',
    (type) => {
      expect(cleanPlateInput(type, 'צ-12a3 45.678 9')).toBe('12345678')
    },
  )

  it('keeps Latin and Hebrew letters and digits for an embassy, in capitals', () => {
    expect(cleanPlateInput('embassy', 'cd 12-34*א')).toBe('CD1234א')
  })

  it('cuts an embassy plate at eleven characters after removing the separators', () => {
    expect(cleanPlateInput('embassy', 'cd-123-456-789-012')).toBe('CD123456789')
  })
})

describe('plateInputError', () => {
  it('accepts 5 to 8 digits on a yellow plate and nothing shorter', () => {
    expect(plateInputError('yellow', '1234')).toBe(FIVE_TO_EIGHT)
    expect(plateInputError('yellow', '12345')).toBeNull()
    expect(plateInputError('yellow', '12345678')).toBeNull()
    expect(plateInputError('yellow', '123456789')).toBe(FIVE_TO_EIGHT)
  })

  it.each(['military', 'police', 'military_police', 'engineering'] as const)(
    'accepts 3 to 8 digits for %s',
    (type) => {
      expect(plateInputError(type, '')).toBe(THREE_TO_EIGHT)
      expect(plateInputError(type, '12')).toBe(THREE_TO_EIGHT)
      expect(plateInputError(type, '123')).toBeNull()
      expect(plateInputError(type, '12345678')).toBeNull()
      expect(plateInputError(type, '123456789')).toBe(THREE_TO_EIGHT)
    },
  )

  it('accepts an embassy plate of up to eleven characters', () => {
    const lengthError = 'יש להזין עד 11 אותיות ומספרים.'
    expect(plateInputError('embassy', '')).toBe(lengthError)
    expect(plateInputError('embassy', '1')).toBeNull()
    expect(plateInputError('embassy', 'CD123456789')).toBeNull()
    expect(plateInputError('embassy', 'CD1234567890')).toBe(lengthError)
  })

  it('asks for at least one digit on an embassy plate', () => {
    expect(plateInputError('embassy', 'CD')).toBe('יש להזין לפחות ספרה אחת.')
  })
})

describe('storedPlateNumber', () => {
  it('adds the fixed letters and dashes that belong to the type', () => {
    expect(storedPlateNumber('yellow', '1234567')).toBe('12-345-67')
    expect(storedPlateNumber('military', '1234567')).toBe('צ-1234567')
    expect(storedPlateNumber('police', '123')).toBe('מ-123')
    expect(storedPlateNumber('military_police', '12345')).toBe('מצ-12345')
    expect(storedPlateNumber('embassy', 'CD1234521')).toBe('CD1234521')
    expect(storedPlateNumber('engineering', '1234567')).toBe('1234567')
  })
})

describe('plateTypeFrom', () => {
  it('keeps a known type whatever the number says', () => {
    expect(plateTypeFrom('engineering', '1234567')).toBe('engineering')
    expect(plateTypeFrom('embassy', 'צ123')).toBe('embassy')
  })

  it('reads a missing or unknown type from the letters', () => {
    expect(plateTypeFrom(undefined, 'צ-1234567')).toBe('military')
    expect(plateTypeFrom(null, 'מ-123')).toBe('police')
    expect(plateTypeFrom('', 'מצ-12345')).toBe('military_police')
    expect(plateTypeFrom('spaceship', 'CD1234521')).toBe('embassy')
  })

  it('falls back to yellow when the number has no letters', () => {
    expect(plateTypeFrom(undefined, '12-345-67')).toBe('yellow')
    expect(plateTypeFrom('spaceship', '1234567')).toBe('yellow')
  })
})

describe('plateTypeFrom agrees with the database on odd numbers', () => {
  it.each([
    ['צ1234567', 'embassy'],
    ['צ-12', 'yellow'],
    ['CD-123', 'yellow'],
    ['cd123', 'yellow'],
    ['CD', 'yellow'],
    ['CD1234567890', 'yellow'],
  ])('reads %s as %s', (number, type) => {
    expect(plateTypeFrom(undefined, number)).toBe(type)
  })
})

describe('platePresentation', () => {
  it('splits the fixed letter from the digits', () => {
    expect(platePresentation('military', 'צ-1234567')).toEqual({ letters: 'צ', serial: '1234567' })
    expect(platePresentation('police', 'מ-123')).toEqual({ letters: 'מ', serial: '123' })
    expect(platePresentation('military_police', 'מצ-12345')).toEqual({
      letters: 'מצ',
      serial: '12345',
    })
  })

  it('shows a yellow plate with its dashes, also when they were not saved', () => {
    expect(platePresentation('yellow', '1234567')).toEqual({ letters: '', serial: '12-345-67' })
  })

  it('never puts civil dashes on an embassy or צמ״ה plate', () => {
    expect(platePresentation('embassy', 'CD1234521')).toEqual({ letters: '', serial: 'CD1234521' })
    expect(platePresentation('embassy', '1234567')).toEqual({ letters: '', serial: '1234567' })
    expect(platePresentation('engineering', '12345678')).toEqual({
      letters: '',
      serial: '12345678',
    })
  })
})

describe('plateLabel', () => {
  it('keeps the letter in text, where the old formatting dropped it', () => {
    expect(plateLabel('military', 'צ-1234567')).toBe('צ-1234567')
    expect(plateLabel('engineering', '1234567')).toBe('1234567')
    expect(plateLabel('yellow', '1234567')).toBe('12-345-67')
  })
})
