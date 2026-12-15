/**
 * Who is acting, for attribution. Every dose confirmation, observation,
 * reminder and record keeps its author (File 04: "preserve author,
 * timestamps, source and audit history"). The name is snapshotted onto the
 * row so a patient can read "recorded by Sara" without needing read access
 * to the caregiver's profile.
 */
import { supabase } from './supabase'
import { useAuthStore } from '../stores/authStore'
import { useSettingsStore } from '../stores/settingsStore'

export interface Actor {
  id: string | null
  /** Preferred name when set, else the first word of the full name. */
  name: string | null
  role: 'patient' | 'caregiver'
}

export function displayName(profile: { preferred_name?: string | null; name?: string | null } | null | undefined): string | null {
  if (!profile) return null
  const preferred = profile.preferred_name?.trim()
  if (preferred) return preferred
  const first = profile.name?.trim().split(/\s+/)[0]
  return first || null
}

/**
 * The name on the Home greeting: the preferred name, else the registered name exactly
 * as entered (founder, 14 Dec 2026, Q18), never only its first word.
 */
export function greetingName(profile: { preferred_name?: string | null; name?: string | null } | null | undefined): string | null {
  return profile?.preferred_name?.trim() || profile?.name?.trim() || null
}

export function currentActor(): Actor {
  const { profile } = useAuthStore.getState()
  return {
    id: profile?.id ?? null,
    name: displayName(profile as any),
    // The side they're acting on: a caregiver in My Health records as the patient.
    role: profile?.role === 'caregiver' && !useSettingsStore.getState().myHealthMode ? 'caregiver' : 'patient',
  }
}

/**
 * Routine care activity for the caregivers' in-app feed (never a push).
 * Fire-and-forget: a failed feed write must never block the action itself.
 */
export function recordActivity(patientId: string, kind: string, payload: Record<string, unknown> = {}): void {
  const actor = currentActor()
  supabase.from('care_activity').insert({
    patient_id: patientId,
    actor_id: actor.id,
    actor_name: actor.name,
    kind,
    payload,
  }).then(({ error }) => { if (error) console.warn('[activity] not recorded:', error.message) })
}
