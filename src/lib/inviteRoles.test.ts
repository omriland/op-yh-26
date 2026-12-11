import { describe, expect, it } from 'vitest'
import { normalizeInviteRoles } from '../../supabase/functions/_shared/inviteRoles'

describe('normalizeInviteRoles', () => {
  it('drops unknown role names', () => {
    expect(normalizeInviteRoles(['responder', 'janitor', 42, null])).toEqual(['responder'])
  })

  it('never grants super_admin', () => {
    expect(normalizeInviteRoles(['super_admin'])).toEqual([])
    expect(normalizeInviteRoles(['super_admin', 'responder'])).toEqual(['responder'])
  })

  it('adds shift_lead and responder to shift_manager', () => {
    expect(normalizeInviteRoles(['shift_manager'])).toEqual([
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })

  it('adds every role below admin, shift_manager included', () => {
    expect(normalizeInviteRoles(['admin'])).toEqual([
      'admin',
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })

  it('adds responder to shift_lead and keeps responder alone', () => {
    expect(normalizeInviteRoles(['shift_lead'])).toEqual(['shift_lead', 'responder'])
    expect(normalizeInviteRoles(['responder'])).toEqual(['responder'])
  })

  it('does not repeat a role that was already sent', () => {
    expect(
      normalizeInviteRoles(['responder', 'shift_lead', 'shift_manager', 'shift_manager']),
    ).toEqual(['shift_manager', 'shift_lead', 'responder'])
  })

  it('keeps an empty list empty, so the caller can refuse it', () => {
    expect(normalizeInviteRoles([])).toEqual([])
    expect(normalizeInviteRoles(['janitor'])).toEqual([])
  })

  it('treats a missing or non-list value as no roles', () => {
    expect(normalizeInviteRoles(undefined)).toEqual([])
    expect(normalizeInviteRoles('admin')).toEqual([])
  })

  it('keeps what the web and Android send today: the full ladder up to admin or shift_lead', () => {
    expect(normalizeInviteRoles(['admin', 'shift_lead', 'responder'])).toEqual([
      'admin',
      'shift_manager',
      'shift_lead',
      'responder',
    ])
    expect(normalizeInviteRoles(['shift_lead', 'responder'])).toEqual(['shift_lead', 'responder'])
  })

  it('adds the roles below the highest one even when only a lone higher role is sent', () => {
    expect(normalizeInviteRoles(['admin', 'responder'])).toEqual([
      'admin',
      'shift_manager',
      'shift_lead',
      'responder',
    ])
  })
})
