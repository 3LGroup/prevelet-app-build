/**
 * Which side of the app a person is using right now (File 02 §12, File 03a §03
 * "Start My Health"): one login can be a caregiver AND monitor their own health.
 *
 * The account keeps its one `profiles.role`. A caregiver who starts My Health
 * gets their own `patients` row (RLS `patients_self` allows it), and this
 * device remembers which mode they last used (settingsStore.myHealthMode).
 * Everything that means "who am I acting as" reads activeRole(), not
 * profile.role:
 *   - routing (AuthGuard, app/index), the patient vs caregiver tab groups
 *   - attribution (actor role on doses, reminders, observations)
 * Things that mean "who is this account" keep profile.role — above all the
 * urgent caregiver screen, which must reach a caregiver in either mode.
 */
import { useAuthStore } from '../stores/authStore'
import { useSettingsStore } from '../stores/settingsStore'
import { activeRole, type ActiveRole } from './role-core'

export { activeRole, canSwitchModes, type ActiveRole } from './role-core'


/** Non-hook read (event handlers, plain functions). */
export function getActiveRole(): ActiveRole | null {
  return activeRole(useAuthStore.getState().profile?.role, useSettingsStore.getState().myHealthMode)
}

/** Hook: re-renders when the account or the mode changes. */
export function useActiveRole(): ActiveRole | null {
  const role = useAuthStore((s) => s.profile?.role)
  const myHealth = useSettingsStore((s) => s.myHealthMode)
  return activeRole(role, myHealth)
}
