import { describe, expect, it } from 'vitest'
import {
  ON_SITE_PATROL_MAX_LENGTH,
  onSitePatrolForInput,
  onSitePatrolForSave,
  shouldRetryShiftBornSaveWithoutOnSitePatrol,
} from './onSitePatrol'

describe('ניידת במקום', () => {
  it('is optional: blank and whitespace store nothing', () => {
    expect(onSitePatrolForSave('')).toBe('')
    expect(onSitePatrolForSave('   ')).toBe('')
    expect(onSitePatrolForSave(null)).toBe('')
    expect(onSitePatrolForSave(undefined)).toBe('')
  })

  it('keeps a short value and cuts anything longer than the cap', () => {
    expect(ON_SITE_PATROL_MAX_LENGTH).toBe(16)
    expect(onSitePatrolForSave('  ניידת 4  ')).toBe('ניידת 4')
    expect(onSitePatrolForInput('ניידת 4')).toBe('ניידת 4')

    const tooLong = 'א'.repeat(ON_SITE_PATROL_MAX_LENGTH + 8)
    expect(onSitePatrolForInput(tooLong)).toBe('א'.repeat(ON_SITE_PATROL_MAX_LENGTH))
    expect(onSitePatrolForSave(`  ${tooLong}  `)).toBe('א'.repeat(ON_SITE_PATROL_MAX_LENGTH))
    expect(onSitePatrolForSave(tooLong).length).toBe(ON_SITE_PATROL_MAX_LENGTH)
  })

  it('retries a blank save on the old function, and keeps a typed value on the call', () => {
    const oldFunction = {
      code: 'PGRST202',
      message: 'Could not find the function public.save_shift_born_event_fill(p_on_site_patrol) in the schema cache',
    }
    expect(
      shouldRetryShiftBornSaveWithoutOnSitePatrol({ ...oldFunction, onSitePatrol: '   ' }),
    ).toBe(true)
    expect(
      shouldRetryShiftBornSaveWithoutOnSitePatrol({ ...oldFunction, onSitePatrol: 'ניידת 4' }),
    ).toBe(false)
    expect(
      shouldRetryShiftBornSaveWithoutOnSitePatrol({
        code: 'P0001',
        message: 'אין הרשאה',
        onSitePatrol: '',
      }),
    ).toBe(false)
  })
})
