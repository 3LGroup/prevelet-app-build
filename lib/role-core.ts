/**
 * The pure part of lib/role.ts (no stores, so it runs under `node --test`).
 * See lib/role.ts for what "active role" means.
 */
export type ActiveRole = 'patient' | 'caregiver'

/** The role this person is acting as right now. */
export function activeRole(
  profileRole: string | null | undefined,
  myHealthMode: boolean,
): ActiveRole | null {
  if (profileRole === 'patient') return 'patient'
  if (profileRole === 'caregiver') return myHealthMode ? 'patient' : 'caregiver'
  return null
}

/**
 * A caregiver account that has its own health record can switch between the two
 * sides. An Individual gets here by caring for someone (lib/my-health.ts
 * becomeCaregiver), so switching works both ways under one login.
 */
export function canSwitchModes(profileRole: string | null | undefined, hasOwnRecord: boolean): boolean {
  return profileRole === 'caregiver' && hasOwnRecord
}
