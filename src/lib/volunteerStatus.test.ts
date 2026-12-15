import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VOLUNTEER_STATUS,
  MAP_LEGEND_PHONE,
  MAP_LEGEND_VOLUNTEER,
  VOLUNTEER_STATUS_LABELS,
  VOLUNTEER_STATUS_OPTIONS,
  isAssignableVolunteerStatus,
  isMapVisibleVolunteerStatus,
  isVolunteerStatus,
  parseVolunteerStatus,
  volunteerStatusLabel,
  volunteerStatusOptionsFor,
} from './volunteerStatus'

describe('volunteerStatus', () => {
  it('exposes the six unit statuses in the agreed Hebrew order', () => {
    expect(VOLUNTEER_STATUS_OPTIONS.map((option) => option.label)).toEqual([
      'מנהלה',
      'חניכה בסיסית',
      'חניכה טלפונית',
      'חניכה ברכב פרטי',
      'משמרות בלבד',
      'מתנדב פעיל',
    ])
  })

  it('labels each stored value in Hebrew', () => {
    expect(VOLUNTEER_STATUS_LABELS.administration).toBe('מנהלה')
    expect(VOLUNTEER_STATUS_LABELS.basic_training).toBe('חניכה בסיסית')
    expect(VOLUNTEER_STATUS_LABELS.phone_training).toBe('חניכה טלפונית')
    expect(VOLUNTEER_STATUS_LABELS.personal_vehicle_training).toBe('חניכה ברכב פרטי')
    expect(VOLUNTEER_STATUS_LABELS.shifts_only).toBe('משמרות בלבד')
    expect(VOLUNTEER_STATUS_LABELS.active_volunteer).toBe('מתנדב פעיל')
  })

  it('accepts only known stored values', () => {
    expect(isVolunteerStatus('active_volunteer')).toBe(true)
    expect(isVolunteerStatus('administration')).toBe(true)
    expect(isVolunteerStatus('מתנדב פעיל')).toBe(false)
    expect(isVolunteerStatus('')).toBe(false)
    expect(isVolunteerStatus(null)).toBe(false)
  })

  it('defaults unknown or missing values to מתנדב פעיל', () => {
    expect(DEFAULT_VOLUNTEER_STATUS).toBe('active_volunteer')
    expect(parseVolunteerStatus(null)).toBe('active_volunteer')
    expect(parseVolunteerStatus('nope')).toBe('active_volunteer')
    expect(parseVolunteerStatus('shifts_only')).toBe('shifts_only')
    expect(volunteerStatusLabel('phone_training')).toBe('חניכה טלפונית')
    expect(volunteerStatusLabel(null)).toBe('מתנדב פעיל')
  })

  it('hides מנהלה, חניכה בסיסית, and משמרות בלבד from maps', () => {
    expect(isMapVisibleVolunteerStatus('administration')).toBe(false)
    expect(isMapVisibleVolunteerStatus('basic_training')).toBe(false)
    expect(isMapVisibleVolunteerStatus('shifts_only')).toBe(false)
    expect(isMapVisibleVolunteerStatus('active_volunteer')).toBe(true)
    expect(isMapVisibleVolunteerStatus('phone_training')).toBe(true)
    expect(isMapVisibleVolunteerStatus('personal_vehicle_training')).toBe(true)
  })

  it('uses the product volunteer-status labels on the map legend', () => {
    expect(MAP_LEGEND_VOLUNTEER).toBe('מתנדב פעיל / חניכה ברכב פרטי')
    expect(MAP_LEGEND_PHONE).toBe('חניכה טלפונית')
  })

  it('recognises the status only the sync writes', () => {
    expect(parseVolunteerStatus('temporarily_inactive')).toBe('temporarily_inactive')
    expect(volunteerStatusLabel('temporarily_inactive')).toBe('לא פעיל זמנית')
  })

  it('does not know a left status', () => {
    expect(isVolunteerStatus('left')).toBe(false)
    expect(parseVolunteerStatus('left')).toBe(DEFAULT_VOLUNTEER_STATUS)
  })

  it('hides temporarily inactive people from maps', () => {
    expect(isMapVisibleVolunteerStatus('temporarily_inactive')).toBe(false)
  })

  it('keeps a sync-only status selectable for the person who has it', () => {
    expect(volunteerStatusOptionsFor('temporarily_inactive').map((option) => option.value)).toContain(
      'temporarily_inactive',
    )
    expect(volunteerStatusOptionsFor('shifts_only')).toBe(VOLUNTEER_STATUS_OPTIONS)
  })

  it('does not let people who left or are temporarily inactive be assigned to events', () => {
    expect(isAssignableVolunteerStatus('temporarily_inactive')).toBe(false)
    expect(isAssignableVolunteerStatus('left')).toBe(false)
    expect(isAssignableVolunteerStatus('active_volunteer')).toBe(true)
    expect(isAssignableVolunteerStatus('basic_training')).toBe(true)
    expect(isAssignableVolunteerStatus('administration')).toBe(true)
  })

  it('never offers the two sync-only values as an admin choice', () => {
    const offered = VOLUNTEER_STATUS_OPTIONS.map((option) => option.value)
    expect(offered).not.toContain('temporarily_inactive')
    expect(offered).not.toContain('left')
  })
})
