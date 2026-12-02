import { describe, expect, it } from 'vitest'
import {
  BUS_LANE_LOCATION_MAX_LENGTH,
  STATION_MAX_LENGTH,
  busLaneLocationForInput,
  busLaneLocationForSave,
  changedPersistColumns,
  emptyEventDraft,
  eventPersistColumns,
  isAbandonedEmptyEventDraft,
  isMissingBusLaneColumn,
  isMissingBusLaneLocationColumn,
} from './eventForm'

describe('מיקום הנת״צ', () => {
  it('is optional: blank and whitespace save as null', () => {
    expect(busLaneLocationForSave('')).toBeNull()
    expect(busLaneLocationForSave('   ')).toBeNull()
    expect(busLaneLocationForSave(undefined)).toBeNull()
    expect(busLaneLocationForSave(null)).toBeNull()
  })

  it('saves trimmed text and keeps an interior space', () => {
    expect(busLaneLocationForSave('  נתיב ימני  ')).toBe('נתיב ימני')
    expect(busLaneLocationForInput('  נתיב ')).toBe('  נתיב ')
  })

  it('caps the typed and stored value at the nearby short-field length', () => {
    expect(BUS_LANE_LOCATION_MAX_LENGTH).toBe(STATION_MAX_LENGTH)
    const long = `  ${'א'.repeat(BUS_LANE_LOCATION_MAX_LENGTH + 10)}  `
    expect(busLaneLocationForInput(long).length).toBe(BUS_LANE_LOCATION_MAX_LENGTH)
    expect(busLaneLocationForSave(long)?.length).toBe(BUS_LANE_LOCATION_MAX_LENGTH)
    expect(busLaneLocationForSave(long)).toBe('א'.repeat(BUS_LANE_LOCATION_MAX_LENGTH))
  })

  it('keeps a create draft that only has the location typed', () => {
    const empty = emptyEventDraft({ full_name: 'א', callsign: '1' })
    expect(isAbandonedEmptyEventDraft(empty, empty.event_date)).toBe(true)
    expect(
      isAbandonedEmptyEventDraft(
        { ...empty, bus_lane_location: 'נתיב שמאלי' },
        empty.event_date,
      ),
    ).toBe(false)
    expect(
      isAbandonedEmptyEventDraft({ ...empty, bus_lane_location: '   ' }, empty.event_date),
    ).toBe(true)
  })

  it('writes the column when the text changes and clears it when erased', () => {
    const previous = {
      ...emptyEventDraft({ id: 'lead-1', full_name: 'א', callsign: '1' }),
      event_type_id: 'type-1',
      road_id: 'road-1',
      bus_lane: true,
      bus_lane_location: 'מפרץ עצירה',
    }
    const context = {
      shiftLeadId: 'lead-1',
      districts: [] as { id: string; name: string }[],
    }
    const edited = changedPersistColumns(
      eventPersistColumns({ draft: previous, ...context }),
      eventPersistColumns({
        draft: { ...previous, bus_lane_location: '  נתיב שמאלי  ' },
        ...context,
      }),
    )
    expect(edited).toEqual({ bus_lane_location: 'נתיב שמאלי' })

    const cleared = changedPersistColumns(
      eventPersistColumns({ draft: previous, ...context }),
      eventPersistColumns({
        draft: { ...previous, bus_lane_location: '   ' },
        ...context,
      }),
    )
    expect(cleared).toEqual({ bus_lane_location: null })
  })

  it('detects a missing location column without treating it as the נת״צ flag', () => {
    expect(
      isMissingBusLaneLocationColumn({
        code: 'PGRST204',
        message: "Could not find the 'bus_lane_location' column of 'events'",
      }),
    ).toBe(true)
    expect(
      isMissingBusLaneLocationColumn({
        message: 'column events.bus_lane_location does not exist',
      }),
    ).toBe(true)
    expect(
      isMissingBusLaneLocationColumn({ code: '42501', message: 'permission denied' }),
    ).toBe(false)
    expect(
      isMissingBusLaneColumn({
        message: 'column events.bus_lane_location does not exist',
      }),
    ).toBe(false)
    expect(
      isMissingBusLaneColumn({
        message: 'column events.bus_lane does not exist',
      }),
    ).toBe(true)
  })
})
