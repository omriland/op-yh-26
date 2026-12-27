import type { AppRole } from './auth'
import { compareAdminUsers } from './adminUserStatus'
import { findDuplicatePlate, phoneDigits, plateNumberForSave } from './format'
import { odometerUnitOf, type OdometerUnit } from './odometerUnit'
import { supabase } from './supabase'
import { syncUserRolesDiff } from './syncUserRolesDiff'
import { fetchAdminLastActive, mergeLastActive } from './userPresence'
import {
  parseAdminUsersInvokeResult,
  type AdminUsersInvokeResult,
} from './adminUsersInvoke'
import type { PersistableAddress, UserAddressRow } from './userAddresses'
import { parseVolunteerStatus, type VolunteerStatus } from './volunteerStatus'
import { parseAvailabilityStatus, type AvailabilityStatus } from './availability'
import { CALLSIGN_IN_USE, isCallsignTaken } from './adminUserDraft'

export type AdminVehicle = {
  id: string
  plate_number: string
  model: string
  archived: boolean
  odometer_unit: OdometerUnit
}

export type AdminUserRow = {
  id: string
  full_name: string
  email: string
  callsign: string
  phone: string | null
  active: boolean
  last_sign_in_at: string | null
  last_active_at: string | null
  /** True until a password is set, or the person signs in with that password. */
  invite_pending: boolean
  otp_login_enabled: boolean
  otp_users_page_enabled: boolean
  volunteer_status: VolunteerStatus
  availability: AvailabilityStatus
  available_from: string | null
  volunteer_system_callsign: string | null
  availability_override_at: string | null
  last_android_seen_at: string | null
  last_android_version_code: number | null
  last_android_version_name: string | null
  roles: AppRole[]
  vehicles: AdminVehicle[]
  addresses: UserAddressRow[]
}

export type InviteUserInput = {
  full_name: string
  email: string
  callsign: string
  phone?: string | null
  volunteer_status: VolunteerStatus
  roles: AppRole[]
  vehicles: { plate_number: string; model: string; odometer_unit: OdometerUnit }[]
  addresses: PersistableAddress[]
}

/** The unit a form was opened with. `null` means a save failed midway, so the stored unit is unknown. */
export type SavedOdometerUnit = OdometerUnit | null

export type SaveUserInput = {
  id: string
  full_name: string
  callsign: string
  phone?: string | null
  volunteer_status: VolunteerStatus
  /** The status the form loaded with. A linked status is locked, so it is sent only when changed. */
  previous_volunteer_status: VolunteerStatus
  /** Set when the profile is linked to the volunteer system, which then owns the status. */
  volunteer_system_callsign: string | null
  roles: AppRole[]
  vehicles: {
    id?: string
    plate_number: string
    model: string
    archived?: boolean
    odometer_unit: OdometerUnit
    saved_odometer_unit?: SavedOdometerUnit
  }[]
  addresses: PersistableAddress[]
}

async function callAdminUsers(
  body: Record<string, unknown>,
): Promise<
  { ok: true; message?: string; user_id?: string; action_link?: string } | { ok: false; error: string }
> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  const token = sessionData.session?.access_token
  if (sessionError || !token) {
    return { ok: false, error: 'יש להתחבר מחדש.' }
  }

  const { data, error } = await supabase.functions.invoke('admin-users', { body })

  if (error) {
    const ctx = (error as { context?: Response }).context
    if (ctx) {
      try {
        const payload = (await ctx.json()) as { error?: string }
        if (payload.error) return { ok: false, error: payload.error }
      } catch {
        /* fall through */
      }
    }
    return { ok: false, error: 'הפעולה נכשלה. בדקו את החיבור ונסו שוב.' }
  }

  return parseAdminUsersInvokeResult(data, error)
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  const { data: profiles, error } = await supabase
    .from('profiles')
    .select(
      'id, full_name, email, callsign, phone, active, invite_pending, otp_login_enabled, otp_users_page_enabled, volunteer_status, availability, available_from, volunteer_system_callsign, availability_override_at, last_android_seen_at, last_android_version_code, last_android_version_name',
    )
    // Deleted accounts stay only as anonymized placeholders for old events.
    .is('deleted_at', null)
    .order('full_name')

  if (error) throw error

  const ids = (profiles ?? []).map((row) => row.id)
  if (ids.length === 0) return []

  const [{ data: roleRows }, { data: vehicleRows, error: vehiclesError }, { data: addressRows }, { data: loginRows }] =
    await Promise.all([
      supabase.from('user_roles').select('user_id, role').in('user_id', ids),
      supabase
        .from('vehicles')
        .select('id, user_id, plate_number, model, archived, odometer_unit')
        .in('user_id', ids),
      supabase
        .from('user_addresses')
        .select('id, user_id, kind, label, formatted_address, place_id, lat, lng')
        .in('user_id', ids),
      supabase.rpc('admin_list_last_sign_in'),
    ])

  // A form opened without the user's vehicles would delete them when it is saved.
  if (vehiclesError) throw vehiclesError

  const lastSignInByUser = new Map(
    ((loginRows ?? []) as { user_id: string; last_sign_in_at: string | null }[]).map((row) => [
      row.user_id,
      row.last_sign_in_at,
    ]),
  )

  const rows = (profiles ?? []).map((profile) => ({
    id: profile.id,
    full_name: profile.full_name,
    email: profile.email,
    callsign: profile.callsign,
    phone: profile.phone,
    active: profile.active !== false,
    last_sign_in_at: lastSignInByUser.get(profile.id) ?? null,
    last_active_at: null,
    invite_pending: Boolean(profile.invite_pending),
    otp_login_enabled: Boolean(profile.otp_login_enabled),
    otp_users_page_enabled: Boolean(profile.otp_users_page_enabled),
    volunteer_status: parseVolunteerStatus(profile.volunteer_status),
    availability: parseAvailabilityStatus(profile.availability),
    available_from:
      typeof profile.available_from === 'string' && profile.available_from
        ? profile.available_from
        : null,
    volunteer_system_callsign: profile.volunteer_system_callsign ?? null,
    availability_override_at: profile.availability_override_at ?? null,
    last_android_seen_at:
      typeof profile.last_android_seen_at === 'string' && profile.last_android_seen_at
        ? profile.last_android_seen_at
        : null,
    last_android_version_code:
      typeof profile.last_android_version_code === 'number'
        ? profile.last_android_version_code
        : null,
    last_android_version_name:
      typeof profile.last_android_version_name === 'string' && profile.last_android_version_name
        ? profile.last_android_version_name
        : null,
    roles: (roleRows ?? [])
      .filter((row) => row.user_id === profile.id)
      .map((row) => row.role as AppRole),
    vehicles: (vehicleRows ?? [])
      .filter((row) => row.user_id === profile.id)
      .map((row) => ({
        id: row.id as string,
        plate_number: row.plate_number as string,
        model: row.model as string,
        archived: Boolean(row.archived),
        odometer_unit: odometerUnitOf(row.odometer_unit),
      })),
    addresses: (addressRows ?? [])
      .filter((row) => row.user_id === profile.id)
      .map((row) => ({
        id: row.id as string,
        kind: row.kind as UserAddressRow['kind'],
        label: (row.label as string | null) ?? null,
        formatted_address: row.formatted_address as string,
        place_id: row.place_id as string,
        lat: Number(row.lat),
        lng: Number(row.lng),
      })),
  }))

  let presenceRows: Awaited<ReturnType<typeof fetchAdminLastActive>> = []
  try {
    presenceRows = await fetchAdminLastActive()
  } catch {
    presenceRows = []
  }

  // Pending invitees → active confirmed → מושבתים; name within group.
  return mergeLastActive(rows, presenceRows).sort(compareAdminUsers)
}

export async function inviteAdminUser(
  input: InviteUserInput,
): Promise<AdminUsersInvokeResult> {
  const taken = await assertCallsignAvailable(input.callsign)
  if (taken.error) return { ok: false, error: taken.error }

  const result = await callAdminUsers({
    action: 'invite',
    ...input,
    phone: input.phone ? phoneDigits(input.phone) : null,
  })
  if (result.ok && result.user_id) {
    await supabase
      .from('profiles')
      .update({
        volunteer_status: input.volunteer_status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', result.user_id)
  }
  return result
}

export function setAdminUserActive(userId: string, active: boolean) {
  return callAdminUsers({
    action: active ? 'reactivate' : 'deactivate',
    user_id: userId,
  })
}

/** Hard-delete Auth user + profile. Blocked when user is lead on events/shifts. */
export function deleteAdminUser(userId: string) {
  return callAdminUsers({
    action: 'delete',
    user_id: userId,
  })
}

/** Regenerate invite link and resend the invite email (pending invitees only). */
export function resendAdminInvite(userId: string) {
  return callAdminUsers({
    action: 'resend_invite',
    user_id: userId,
    send_email: true,
  })
}

/**
 * The member's current invite link for clipboard copy (no email). The same
 * link as their email while it is valid; a new one only if it expired.
 */
export function copyAdminInviteLink(userId: string) {
  return callAdminUsers({
    action: 'copy_invite_link',
    user_id: userId,
    send_email: false,
  })
}

export {
  archiveVehicle as archiveAdminVehicle,
  deleteVehicle as deleteAdminVehicle,
  unarchiveVehicle as unarchiveAdminVehicle,
} from './vehicles'

async function assertCallsignAvailable(
  callsign: string,
  exceptId?: string,
): Promise<{ error: string | null }> {
  const { data, error } = await supabase.from('profiles').select('id, callsign')
  if (error) {
    return { error: 'שמירת המשתמש נכשלה. בדקו את החיבור ונסו שוב.' }
  }
  if (isCallsignTaken(callsign, data ?? [], exceptId)) {
    return { error: CALLSIGN_IN_USE }
  }
  return { error: null }
}

const VOLUNTEER_STATUS_LOCKED_ERROR = 'הסטטוס מתעדכן ממערכת המתנדבים ולא ניתן לשנות אותו כאן.'

/** Reads the link fresh: the sync may have linked the person after the users list loaded. */
async function isLinkedToVolunteerSystem(userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('profiles')
    .select('volunteer_system_callsign')
    .eq('id', userId)
    .maybeSingle()
  return Boolean(data?.volunteer_system_callsign)
}

async function shouldSendVolunteerStatus(input: SaveUserInput): Promise<boolean> {
  if (input.volunteer_status === input.previous_volunteer_status) return false
  if (input.volunteer_system_callsign) return false
  return !(await isLinkedToVolunteerSystem(input.id))
}

export async function saveAdminUser(input: SaveUserInput): Promise<{ error: string | null }> {
  const taken = await assertCallsignAvailable(input.callsign, input.id)
  if (taken.error) return taken

  const sendVolunteerStatus = await shouldSendVolunteerStatus(input)

  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      full_name: input.full_name.trim(),
      callsign: input.callsign.trim(),
      phone: input.phone ? phoneDigits(input.phone) || null : null,
      ...(sendVolunteerStatus ? { volunteer_status: input.volunteer_status } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.id)

  if (profileError) {
    if (profileError.message?.includes(VOLUNTEER_STATUS_LOCKED_ERROR)) {
      return { error: VOLUNTEER_STATUS_LOCKED_ERROR }
    }
    return { error: 'שמירת המשתמש נכשלה. בדקו את החיבור ונסו שוב.' }
  }

  // Diff roles instead of delete-all + insert. Deleting the admin's own
  // `admin` row first would fail the follow-up insert under RLS (has_role).
  const rolesSync = await syncUserRoles(input.id, input.roles)
  if (rolesSync.error) return rolesSync

  const vehiclesSync = await syncUserVehicles(input.id, input.vehicles)
  if (vehiclesSync.error) return vehiclesSync

  const addressesSync = await syncUserAddresses(input.id, input.addresses)
  if (addressesSync.error) return addressesSync

  return { error: null }
}

export async function syncUserAddresses(
  userId: string,
  nextAddresses: PersistableAddress[],
): Promise<{ error: string | null }> {
  const { data: existing, error: readError } = await supabase
    .from('user_addresses')
    .select('id')
    .eq('user_id', userId)

  if (readError) {
    return { error: 'שמירת הכתובות נכשלה.' }
  }

  const nextWithIds = nextAddresses.filter((address) => address.id)
  const nextIds = new Set(nextWithIds.map((address) => address.id!))

  for (const row of existing ?? []) {
    if (!nextIds.has(row.id as string)) {
      const { error } = await supabase.from('user_addresses').delete().eq('id', row.id)
      if (error) {
        return { error: 'שמירת הכתובות נכשלה.' }
      }
    }
  }

  for (const address of nextWithIds) {
    const { error } = await supabase
      .from('user_addresses')
      .update({
        kind: address.kind,
        label: address.label,
        formatted_address: address.formatted_address,
        place_id: address.place_id,
        lat: address.lat,
        lng: address.lng,
        updated_at: new Date().toISOString(),
      })
      .eq('id', address.id!)
      .eq('user_id', userId)
    if (error) {
      return { error: 'שמירת הכתובות נכשלה.' }
    }
  }

  const toInsert = nextAddresses.filter((address) => !address.id)
  if (toInsert.length > 0) {
    const { error } = await supabase.from('user_addresses').insert(
      toInsert.map((address) => ({
        user_id: userId,
        kind: address.kind,
        label: address.label,
        formatted_address: address.formatted_address,
        place_id: address.place_id,
        lat: address.lat,
        lng: address.lng,
      })),
    )
    if (error) {
      return { error: 'שמירת הכתובות נכשלה.' }
    }
  }

  return { error: null }
}

/**
 * The unit to save, or nothing when it is still the one the form was opened with, so an old open
 * form cannot undo a unit that someone else just set.
 */
export function changedOdometerUnit(vehicle: {
  odometer_unit: OdometerUnit
  saved_odometer_unit?: SavedOdometerUnit
}): { odometer_unit?: OdometerUnit } {
  if (vehicle.odometer_unit === vehicle.saved_odometer_unit) return {}
  return { odometer_unit: vehicle.odometer_unit }
}

/** After a failed save, a changed unit may or may not be stored, so the next save must send it. */
export function savedUnitAfterFailedSave(vehicle: {
  odometer_unit: OdometerUnit
  saved_odometer_unit?: SavedOdometerUnit
}): SavedOdometerUnit | undefined {
  return vehicle.odometer_unit === vehicle.saved_odometer_unit ? vehicle.saved_odometer_unit : null
}

/** What an active vehicle row is saved with. */
export function adminVehicleFields(vehicle: {
  plate_number: string
  model: string
  odometer_unit: OdometerUnit
  saved_odometer_unit?: SavedOdometerUnit
}) {
  return {
    plate_number: plateNumberForSave(vehicle.plate_number) || vehicle.plate_number.trim(),
    model: vehicle.model.trim(),
    archived: false,
    ...changedOdometerUnit(vehicle),
  }
}

async function syncUserVehicles(
  userId: string,
  nextVehicles: SaveUserInput['vehicles'],
): Promise<{ error: string | null }> {
  if (findDuplicatePlate(nextVehicles)) {
    return { error: 'לא ניתן לשייך את אותה לוחית רישוי יותר מפעם אחת לאותו משתמש.' }
  }

  const { data: existing, error: readError } = await supabase
    .from('vehicles')
    .select('id, plate_number, model, archived')
    .eq('user_id', userId)

  if (readError) {
    return { error: 'שמירת הרכבים נכשלה.' }
  }

  const existingRows = existing ?? []
  const nextWithIds = nextVehicles.filter((vehicle) => vehicle.id)
  const nextIds = new Set(nextWithIds.map((vehicle) => vehicle.id!))

  for (const row of existingRows) {
    if (!nextIds.has(row.id as string)) {
      const { error } = await supabase.from('vehicles').delete().eq('id', row.id)
      if (error) {
        return { error: 'שמירת הרכבים נכשלה.' }
      }
    }
  }

  for (const vehicle of nextWithIds) {
    if (vehicle.archived) {
      const { error } = await supabase
        .from('vehicles')
        .update({ archived: true, ...changedOdometerUnit(vehicle) })
        .eq('id', vehicle.id!)
        .eq('user_id', userId)
      if (error) {
        return { error: 'שמירת הרכבים נכשלה.' }
      }
      continue
    }

    const fields = adminVehicleFields(vehicle)
    if (!fields.plate_number || !fields.model) continue
    const { error } = await supabase
      .from('vehicles')
      .update(fields)
      .eq('id', vehicle.id!)
      .eq('user_id', userId)
    if (error) {
      if (error.code === '23505') {
        return { error: 'לא ניתן לשייך את אותה לוחית רישוי יותר מפעם אחת לאותו משתמש.' }
      }
      return { error: 'שמירת הרכבים נכשלה.' }
    }
  }

  const toInsert = nextVehicles.filter(
    (vehicle) => !vehicle.id && vehicle.plate_number.trim() && vehicle.model.trim(),
  )
  if (toInsert.length > 0) {
    const { error } = await supabase.from('vehicles').insert(
      toInsert.map((vehicle) => ({
        user_id: userId,
        ...adminVehicleFields(vehicle),
      })),
    )
    if (error) {
      if (error.code === '23505') {
        return { error: 'לא ניתן לשייך את אותה לוחית רישוי יותר מפעם אחת לאותו משתמש.' }
      }
      return { error: 'שמירת הרכבים נכשלה.' }
    }
  }

  return { error: null }
}

async function syncUserRoles(
  userId: string,
  nextRoles: AppRole[],
): Promise<{ error: string | null }> {
  const { data: existing, error: readError } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)

  if (readError) {
    return { error: 'שמירת התפקידים נכשלה.' }
  }

  const current = (existing ?? []).map((row) => row.role as AppRole)
  const { toAdd, toRemove } = syncUserRolesDiff(current, nextRoles)

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from('user_roles')
      .delete()
      .eq('user_id', userId)
      .in('role', toRemove)
    if (error) {
      return { error: 'שמירת התפקידים נכשלה.' }
    }
  }

  if (toAdd.length > 0) {
    const { error } = await supabase
      .from('user_roles')
      .insert(toAdd.map((role) => ({ user_id: userId, role })))
    if (error) {
      return { error: 'שמירת התפקידים נכשלה.' }
    }
  }

  return { error: null }
}

export async function setAdminUserPassword(input: {
  userId: string
  password: string
  forceChange?: boolean
}): Promise<{ error: string | null }> {
  const result = await callAdminUsers({
    action: 'set_password',
    user_id: input.userId,
    password: input.password,
    force_change: input.forceChange ?? false,
  })
  return result.ok ? { error: null } : { error: result.error }
}

export async function setAdminUserEmail(input: {
  userId: string
  email: string
}): Promise<{ error: string | null }> {
  const result = await callAdminUsers({
    action: 'set_email',
    user_id: input.userId,
    email: input.email,
  })
  return result.ok ? { error: null } : { error: result.error }
}
