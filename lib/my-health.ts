/**
 * "Start My Health" (File 02 §12, File 03a §03): a caregiver monitors their own
 * health with the same account. See lib/role.ts for how the mode is read.
 *
 * Starting creates the caregiver's own `patients` row once (RLS
 * `patients_self`: profile_id = auth.uid()), then switches this device to My
 * Health; routing then sends them through the same patient onboarding as
 * anyone else. Switching back never deletes anything.
 */
import { supabase } from './supabase'
import { useAuthStore } from '../stores/authStore'
import { useSettingsStore } from '../stores/settingsStore'
import { logAudit } from './audit'

const deviceTimeZone = (): string | null => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch { return null }
}

export async function startMyHealth(): Promise<{ ok: true } | { ok: false }> {
  const { user, patient } = useAuthStore.getState()
  if (!user) return { ok: false }
  if (!patient) {
    const { data, error } = await supabase.from('patients').insert({
      profile_id: user.id,
      chronic_illnesses: [],
      medications: [],
      blood_thinner: false,
      dialysis: false,
      risk_tier: 'low',
      monitoring_tier: 1,
      state: 'active',
      check_in_streak: 0,
      timezone: deviceTimeZone(),
    }).select('*').single()
    if (error || !data) {
      // A record made on another device (or a double tap) — use that one.
      await useAuthStore.getState().fetchPatient()
      if (!useAuthStore.getState().patient) {
        console.warn('[my-health] could not create the health record:', error?.message)
        return { ok: false }
      }
    } else {
      useAuthStore.setState({ patient: data, patientState: 'ok' })
      logAudit('my_health.start', { entity: 'patients', patientId: data.id })
    }
  }
  useSettingsStore.getState().setMyHealthMode(true)
  return { ok: true }
}

/**
 * An Individual gains the caregiver side (Nov 2026 item 3): the account's role
 * becomes caregiver and its own record stays, which is exactly a caregiver who
 * has started My Health. They stay on My Health until they choose to switch.
 * Called after a code is redeemed, so a mistyped code changes nothing.
 */
export async function becomeCaregiver(): Promise<{ ok: boolean }> {
  const { user, profile, fetchProfile } = useAuthStore.getState()
  if (!user) return { ok: false }
  if (profile?.role === 'caregiver') return { ok: true }
  useSettingsStore.getState().setMyHealthMode(true)
  const { error } = await supabase.from('profiles').update({ role: 'caregiver' }).eq('id', user.id)
  if (error) {
    console.warn('[my-health] could not add the caregiver side:', error.message)
    return { ok: false }
  }
  await fetchProfile()
  logAudit('my_health.become_caregiver', { entity: 'profiles' })
  return { ok: true }
}

// Leaving My Health sends AuthGuard to caregiver Home, and a push made at the same
// moment is overwritten by that redirect. So the person waits here, and Home opens
// them once it has landed.
let pendingPerson: string | null = null

/** From My Health straight to someone's dashboard. */
export function switchToPerson(patientId: string): void {
  pendingPerson = patientId
  useSettingsStore.getState().setMyHealthMode(false)
}

export function takePendingPerson(): string | null {
  const id = pendingPerson
  pendingPerson = null
  return id
}

export function switchToCaregiving(): void {
  useSettingsStore.getState().setMyHealthMode(false)
}
