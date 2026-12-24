import { describe, expect, it } from 'vitest'
import {
  TREATED_PLATE_DUPLICATE_ERROR,
  TREATED_PLATE_LEFTOVER_ERROR,
  TREATED_PLATE_LENGTH_ERROR,
  applyTreatedPlateLookup,
  commitTreatedPlate,
  emptyTreatedPlateFields,
  failTreatedPlateLookup,
  leftoverTreatedPlateError,
  mapTreatedPlateRows,
  mergeTreatedPlates,
  removeTreatedPlate,
  restoreTreatedPlates,
  setTreatedPlateLeftWhere,
  settleTreatedPlatePending,
  treatedPlateCaption,
  treatedPlateMeta,
} from './treatedPlates'

const blank = emptyTreatedPlateFields()

describe('commitTreatedPlate', () => {
  it('formats 7 digits with hyphens and appends', () => {
    const result = commitTreatedPlate('yellow', '1234567', [])
    expect(result).toEqual({
      ok: true,
      plate: { plate_number: '12-345-67', ...blank },
      plates: [{ plate_number: '12-345-67', ...blank }],
    })
  })

  it('formats 8 digits with hyphens', () => {
    const result = commitTreatedPlate('yellow', '71386301', [])
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.plate.plate_number).toBe('713-86-301')
  })

  it('formats 5 and 6 digits with hyphens', () => {
    expect(commitTreatedPlate('yellow', '76543', [])).toEqual({
      ok: true,
      plate: { plate_number: '76-543', ...blank },
      plates: [{ plate_number: '76-543', ...blank }],
    })
    const six = commitTreatedPlate('yellow', '123456', [])
    expect(six.ok).toBe(true)
    if (six.ok) expect(six.plate.plate_number).toBe('123-456')
  })

  it('rejects 4 digits', () => {
    expect(commitTreatedPlate('yellow', '1234', [])).toEqual({
      ok: false,
      error: TREATED_PLATE_LENGTH_ERROR,
    })
  })

  it('rejects duplicate by digits', () => {
    const existing = [{ plate_number: '12-345-67', ...blank }]
    expect(commitTreatedPlate('yellow', '1234567', existing)).toEqual({
      ok: false,
      error: TREATED_PLATE_DUPLICATE_ERROR,
    })
  })
})

describe('commitTreatedPlate for the other plate types', () => {
  it('keeps the registry lookup for the yellow plate', () => {
    const result = commitTreatedPlate('yellow', '1234567', [])
    expect(result.ok && result.plate.details_status).toBe('pending')
  })

  it.each([
    ['police', '12345', 'מ-12345'],
    ['military_police', '12345', 'מצ-12345'],
    ['embassy', 'cd 12-34', 'CD1234'],
    ['engineering', '1234567', '1234567'],
  ] as const)('stores %s %s as %s', (type, typed, stored) => {
    const result = commitTreatedPlate(type, typed, [])
    expect(result.ok && result.plate).toMatchObject({
      plate_type: type,
      plate_number: stored,
      details_status: 'ready',
    })
  })

  it('refuses nine digits instead of cutting them', () => {
    expect(commitTreatedPlate('yellow', '123456789', []).ok).toBe(false)
  })

  it('compares embassy plates by their digits', () => {
    const first = commitTreatedPlate('embassy', 'CD123', [])
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(commitTreatedPlate('embassy', 'AB123', first.plates)).toEqual({
      ok: false,
      error: TREATED_PLATE_DUPLICATE_ERROR,
    })
  })

  it('stores the type with its fixed letter, and waits for no registry lookup', () => {
    const result = commitTreatedPlate('military', '1234567', [])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.plate).toEqual({
      plate_type: 'military',
      plate_number: 'צ-1234567',
      model: null,
      color: null,
      left_where: null,
      manufacturer: null,
      logo_slug: null,
      details_status: 'ready',
    })
    expect(result.plates).toEqual([result.plate])
  })

  it('checks the length rule of the chosen type', () => {
    expect(commitTreatedPlate('police', '123', []).ok).toBe(true)
    expect(commitTreatedPlate('police', '12', [])).toEqual({
      ok: false,
      error: 'יש להזין 3 עד 8 ספרות.',
    })
  })

  it('rejects the same digits under another type', () => {
    const existing = [{ plate_number: '12-345-67', ...blank }]
    expect(commitTreatedPlate('engineering', '1234567', existing)).toEqual({
      ok: false,
      error: TREATED_PLATE_DUPLICATE_ERROR,
    })
  })
})

describe('leftoverTreatedPlateError', () => {
  it('ignores leftover on draft', () => {
    expect(leftoverTreatedPlateError('123', 'draft')).toBeUndefined()
  })

  it('errors leftover digits on complete', () => {
    expect(leftoverTreatedPlateError('123', 'complete')).toBe(TREATED_PLATE_LEFTOVER_ERROR)
  })

  it('allows empty pending on complete', () => {
    expect(leftoverTreatedPlateError('', 'complete')).toBeUndefined()
  })
})

describe('settleTreatedPlatePending', () => {
  it('leaves a complete plate in the open field on draft', () => {
    expect(settleTreatedPlatePending('yellow', '24100502', [], 'draft')).toEqual({
      ok: true,
      plates: [],
      pending: '24100502',
      committed: null,
    })
  })

  it('commits a complete 8-digit leftover on complete', () => {
    const plate = { plate_number: '241-00-502', ...blank }
    expect(settleTreatedPlatePending('yellow', '24100502', [], 'complete')).toEqual({
      ok: true,
      plates: [plate],
      pending: '',
      committed: plate,
    })
  })

  it('commits a complete 5-digit leftover on complete', () => {
    const plate = { plate_number: '76-543', ...blank }
    expect(settleTreatedPlatePending('yellow', '76543', [], 'complete')).toEqual({
      ok: true,
      plates: [plate],
      pending: '',
      committed: plate,
    })
  })

  it('still errors incomplete leftover digits on complete', () => {
    expect(settleTreatedPlatePending('yellow', '241', [], 'complete')).toEqual({
      ok: false,
      error: TREATED_PLATE_LEFTOVER_ERROR,
    })
  })

  it('surfaces a duplicate instead of leftover when the open plate is already on the list', () => {
    const existing = [{ plate_number: '241-00-502', ...blank }]
    expect(settleTreatedPlatePending('yellow', '24100502', existing, 'complete')).toEqual({
      ok: false,
      error: TREATED_PLATE_DUPLICATE_ERROR,
    })
  })
})

describe('settleTreatedPlatePending for the other plate types', () => {
  it('commits a finished plate with the type that was chosen', () => {
    const settled = settleTreatedPlatePending('military_police', '123', [], 'complete')
    expect(settled.ok).toBe(true)
    if (!settled.ok) return
    expect(settled.committed?.plate_type).toBe('military_police')
    expect(settled.plates.map((plate) => plate.plate_number)).toEqual(['מצ-123'])
    expect(settled.pending).toBe('')
  })

  it('asks to finish a plate that is too short for its type', () => {
    expect(settleTreatedPlatePending('military', '12', [], 'complete')).toEqual({
      ok: false,
      error: TREATED_PLATE_LEFTOVER_ERROR,
    })
  })

  it('stops on leftover embassy letters that are not a plate yet', () => {
    expect(settleTreatedPlatePending('embassy', 'CD', [], 'complete')).toEqual({
      ok: false,
      error: TREATED_PLATE_LEFTOVER_ERROR,
    })
  })
})

describe('restoreTreatedPlates', () => {
  it('gives plates from a copy saved before types existed their type, and keeps the rest', () => {
    const { plate_type: _omitted, ...untyped } = blank
    const engineering = {
      ...blank,
      plate_type: 'engineering' as const,
      plate_number: '4445556',
      details_status: 'ready' as const,
    }
    expect(
      restoreTreatedPlates([
        { ...untyped, plate_number: '12-345-67' },
        { ...untyped, plate_number: 'צ-1234' },
        engineering,
      ], []),
    ).toEqual([
      { ...blank, plate_number: '12-345-67' },
      { ...blank, plate_type: 'military', plate_number: 'צ-1234', details_status: 'ready' },
      engineering,
    ])
  })
})

describe('restoreTreatedPlates next to the saved report', () => {
  it('takes a missing type from the saved plate, so bare צמ״ה digits do not turn yellow', () => {
    const { plate_type: _omitted, ...untyped } = blank
    const saved = mapTreatedPlateRows([{ plate_type: 'engineering', plate_number: '1234567' }])
    const [restored] = restoreTreatedPlates([{ ...untyped, plate_number: '1234567' }], saved)
    expect(restored?.plate_type).toBe('engineering')
  })
})

describe('a plate added here and the same plate loaded after a save', () => {
  it('reads the same as text, so the draft is not offered as unsent', () => {
    const added = commitTreatedPlate('military', '1234567', [])
    const loaded = mapTreatedPlateRows([{ plate_type: 'military', plate_number: 'צ-1234567' }])
    expect(added.ok && JSON.stringify(added.plates)).toBe(JSON.stringify(loaded))
  })
})

describe('treatedPlateCaption', () => {
  it('joins model and color', () => {
    expect(treatedPlateCaption('REXTON', 'שחור')).toBe('REXTON · שחור')
  })

  it('shows a single side when the other is missing', () => {
    expect(treatedPlateCaption('REXTON', null)).toBe('REXTON')
    expect(treatedPlateCaption(null, 'שחור')).toBe('שחור')
    expect(treatedPlateCaption(null, null)).toBeNull()
  })
})

describe('treatedPlateMeta', () => {
  it('joins caption and left_where with a middle dot', () => {
    expect(
      treatedPlateMeta({
        model: 'TIGUAN',
        color: 'שנהב לבן',
        left_where: 'הועמס על גרר',
      }),
    ).toBe('TIGUAN · שנהב לבן · הועמס על גרר')
  })

  it('skips empty parts', () => {
    expect(treatedPlateMeta({ model: null, color: null, left_where: 'שוליים' })).toBe('שוליים')
    expect(treatedPlateMeta({ model: 'REXTON', color: null, left_where: null })).toBe('REXTON')
    expect(treatedPlateMeta({ model: null, color: null, left_where: null })).toBeNull()
  })
})

describe('removeTreatedPlate', () => {
  it('drops by digit match', () => {
    const plates = [
      { plate_number: '12-345-67', ...blank },
      {
        plate_number: '713-86-301',
        plate_type: 'yellow' as const,
        model: 'REXTON',
        color: 'שחור',
        left_where: 'שוליים',
        manufacturer: null,
        logo_slug: null,
        details_status: 'pending' as const,
      },
    ]
    expect(removeTreatedPlate(plates, '1234567')).toEqual([plates[1]])
  })
})

describe('setTreatedPlateLeftWhere', () => {
  it('updates matching plate and stores empty as null', () => {
    const plates = [
      { plate_number: '12-345-67', ...blank },
      {
        plate_number: '713-86-301',
        plate_type: 'yellow' as const,
        model: 'REXTON',
        color: 'שחור',
        left_where: null,
        manufacturer: null,
        logo_slug: null,
        details_status: 'pending' as const,
      },
    ]
    expect(setTreatedPlateLeftWhere(plates, '71386301', 'שוליים')).toEqual([
      plates[0],
      { ...plates[1], left_where: 'שוליים' },
    ])
    expect(setTreatedPlateLeftWhere(plates, '71386301', '')).toEqual([
      plates[0],
      { ...plates[1], left_where: null },
    ])
  })
})

describe('failTreatedPlateLookup', () => {
  it('marks matching plate as failed', () => {
    const plates = [{ plate_number: '713-86-301', ...blank }]
    expect(failTreatedPlateLookup(plates, '71386301')).toEqual([
      { ...plates[0], details_status: 'failed' },
    ])
  })
})

describe('applyTreatedPlateLookup', () => {
  it('sets manufacturer and resolves logo slug', () => {
    const plates = [{ plate_number: '713-86-301', ...blank }]
    expect(
      applyTreatedPlateLookup(plates, '71386301', {
        model: 'REXTON',
        color: 'שחור',
        manufacturer: 'סאנגיונג ד.קור',
      }),
    ).toEqual([
      {
        plate_number: '713-86-301',
        plate_type: 'yellow' as const,
        model: 'REXTON',
        color: 'שחור',
        left_where: null,
        manufacturer: 'סאנגיונג ד.קור',
        logo_slug: 'ssangyong',
        details_status: 'ready',
      },
    ])
  })
})

describe('registry details and other plate types', () => {
  it('leaves a plate of another type alone when a late answer has the same digits', () => {
    const military = [{ ...blank, plate_type: 'military' as const, plate_number: 'צ-1234567' }]
    const hit = { model: 'REXTON', color: 'שחור', manufacturer: null }
    expect(applyTreatedPlateLookup(military, '1234567', hit)).toEqual(military)
    expect(failTreatedPlateLookup(military, '1234567')).toEqual(military)
  })
})

describe('mapTreatedPlateRows', () => {
  it('reads the saved type', () => {
    const rows = mapTreatedPlateRows([
      { plate_type: 'engineering', plate_number: '1234567', sort_order: 0 },
      { plate_type: 'police', plate_number: 'מ-12345', sort_order: 1 },
    ])
    expect(rows.map((row) => row.plate_type)).toEqual(['engineering', 'police'])
  })

  it('maps left_where, manufacturer, logo and order', () => {
    expect(
      mapTreatedPlateRows([
        {
          plate_number: '713-86-301',
          plate_type: 'yellow' as const,
          model: 'REXTON',
          color: 'שחור',
          left_where: 'חניה',
          manufacturer: 'סאנגיונג ד.קור',
          logo_slug: 'ssangyong',
          sort_order: 1,
        },
        { plate_number: '12-345-67', model: null, color: null, left_where: null, sort_order: 0 },
      ]),
    ).toEqual([
      {
        plate_number: '12-345-67',
        plate_type: 'yellow' as const,
        model: null,
        color: null,
        left_where: null,
        manufacturer: null,
        logo_slug: null,
        details_status: 'ready',
      },
      {
        plate_number: '713-86-301',
        plate_type: 'yellow' as const,
        model: 'REXTON',
        color: 'שחור',
        left_where: 'חניה',
        manufacturer: 'סאנגיונג ד.קור',
        logo_slug: 'ssangyong',
        details_status: 'ready',
      },
    ])
  })
})

describe('mergeTreatedPlates', () => {
  it('keeps two vehicles whose digits match under different plate types', () => {
    const police = { ...blank, plate_type: 'police' as const, plate_number: 'מ-12345' }
    const military = { ...blank, plate_type: 'military' as const, plate_number: 'צ-12345' }
    expect(mergeTreatedPlates([police], [military])).toEqual([police, military])
  })

  it('keeps event-keyed plates first and appends responder-keyed ones', () => {
    const shared = { plate_number: '11-111-11', ...blank }
    const mine = { plate_number: '63-307-78', ...blank }
    expect(mergeTreatedPlates([shared], [mine])).toEqual([shared, mine])
  })

  it('surfaces responder-keyed plates when the event has none', () => {
    const mine = { plate_number: '146-66-801', ...blank }
    expect(mergeTreatedPlates([], [mine], [])).toEqual([mine])
  })

  it('drops a plate two responders logged for the same event', () => {
    const first = { plate_number: '31-272-54', ...blank, color: 'אדום מטל' }
    const second = { plate_number: '31-272-54', ...blank }
    expect(mergeTreatedPlates([], [first], [second])).toEqual([first])
  })
})
