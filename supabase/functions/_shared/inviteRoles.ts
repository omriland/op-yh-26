// Roles an admin may hand out when inviting a user, lowest first. A role implies every
// role below it, so a מנהל משמרות is always also an אחמ״ש and a מתנדב. super_admin is
// never here: it is a database-only grant.
const INVITABLE_ROLES = ["responder", "shift_lead", "shift_manager", "admin"] as const;

export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export function normalizeInviteRoles(roles: unknown): InvitableRole[] {
  if (!Array.isArray(roles)) return [];
  const highestIndex = INVITABLE_ROLES.reduce(
    (highest, role, index) => (roles.includes(role) ? index : highest),
    -1,
  );
  return INVITABLE_ROLES.slice(0, highestIndex + 1).reverse();
}
