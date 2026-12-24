import { describe, expect, it } from 'vitest'
import { MAP_PIN_LEGEND_STATUSES, MAP_PIN_STATUS_ICON_PATHS, mapPinStatusTone } from './mapPinStatus'
import {
  VOLUNTEER_STATUS_LABELS,
  isMapVisibleVolunteerStatus,
  type VolunteerStatus,
} from './volunteerStatus'

const visibleStatuses = (Object.keys(VOLUNTEER_STATUS_LABELS) as VolunteerStatus[]).filter(
  isMapVisibleVolunteerStatus,
)

describe('map pin statuses', () => {
  it('gives every status shown on the map its own tone', () => {
    expect(new Set(visibleStatuses.map(mapPinStatusTone)).size).toBe(visibleStatuses.length)
  })

  it('gives every tone its own icon, so color is never the only sign', () => {
    const icons = visibleStatuses.map((status) =>
      MAP_PIN_STATUS_ICON_PATHS[mapPinStatusTone(status)].join(),
    )
    expect(new Set(icons).size).toBe(visibleStatuses.length)
  })

  it('explains every status shown on the map in the legend, under its product name', () => {
    const legend = new Map(MAP_PIN_LEGEND_STATUSES.map((row) => [row.tone, row.label]))
    expect(legend.size).toBe(visibleStatuses.length)
    for (const status of visibleStatuses) {
      expect(legend.get(mapPinStatusTone(status))).toBe(VOLUNTEER_STATUS_LABELS[status])
    }
  })
})
