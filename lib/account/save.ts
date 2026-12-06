/**
 * Writes made from Profile. Every write checks Supabase's `{ error }`, says
 * so kindly when it fails, and refreshes the auth store when it succeeds, so
 * every screen reading `profile` / `patient` sees the change.
 */
import { supabase } from '../supabase'
import { useAuthStore } from '../../stores/authStore'
import { recalculatePatientTier } from '../event-manager'
import { t } from '../i18n'
import { notifySaveFailed } from './notify'
import { DIALYSIS, withDialysis } from '../../supabase/functions/_shared/review/conditions'
import type { Patient, Profile } from '../../types/database'

type PatientPatch = Partial<Omit<Patient, 'id' | 'profile_id' | 'created_at'>>
type ProfilePatch = Partial<Pick<Profile, 'name' | 'preferred_name' | 'avatar_url' | 'language' | 'insurance_provider' | 'insurance_provider_other'>>

/**
 * Update the signed-in person's patient record. `recalcTier` re-runs the
 * monitoring-tier engine (lib/event-manager) — for anything that feeds it:
 * conditions, blood thinner, dialysis, mobility, cognition.
 */
export async function savePatient(patch: PatientPatch, opts: { recalcTier?: boolean; quiet?: boolean } = {}): Promise<boolean> {
  const { patient, fetchPatient } = useAuthStore.getState()
  if (!patient) {
    if (!opts.quiet) notifySaveFailed(t('acct.noRecordBody'))
    return false
  }
  // Dialysis is on the condition list and is also the dialysis switch: one fact, kept in step.
  if (patch.chronic_illnesses && patch.dialysis === undefined) {
    patch = { ...patch, dialysis: patch.chronic_illnesses.includes(DIALYSIS) }
  } else if (patch.dialysis !== undefined && !patch.chronic_illnesses) {
    patch = { ...patch, chronic_illnesses: withDialysis(patient.chronic_illnesses, !!patch.dialysis) }
  }
  const { error } = await supabase.from('patients').update(patch).eq('id', patient.id)
  if (error) {
    console.warn('[account] patient update failed:', error.message)
    if (!opts.quiet) notifySaveFailed()
    return false
  }
  if (opts.recalcTier) await recalculatePatientTier(patient.id)
  await fetchPatient()
  return true
}

/** Update the signed-in person's profile row. */
export async function saveProfile(patch: ProfilePatch, opts: { quiet?: boolean } = {}): Promise<boolean> {
  const { profile, fetchProfile } = useAuthStore.getState()
  if (!profile) {
    if (!opts.quiet) notifySaveFailed(t('acct.noRecordBody'))
    return false
  }
  const { error } = await supabase.from('profiles').update(patch).eq('id', profile.id)
  if (error) {
    console.warn('[account] profile update failed:', error.message)
    if (!opts.quiet) notifySaveFailed()
    return false
  }
  await fetchProfile()
  return true
}

export interface BodyMeasures {
  heightCm: number | null
  weightKg: number | null
}

/** Height and baseline weight live in patient_clinical. */
export async function loadBodyMeasures(patientId: string): Promise<BodyMeasures> {
  const { data, error } = await supabase
    .from('patient_clinical')
    .select('height_cm, baseline_weight_kg')
    .eq('patient_id', patientId)
    .maybeSingle()
  if (error) console.warn('[account] body measures failed to load:', error.message)
  const row = (data ?? {}) as { height_cm?: number | null; baseline_weight_kg?: number | null }
  return { heightCm: row.height_cm ?? null, weightKg: row.baseline_weight_kg ?? null }
}

/** Height (cm), or null to clear it. */
export async function saveHeight(patientId: string, heightCm: number | null): Promise<boolean> {
  const { error } = await supabase
    .from('patient_clinical')
    .upsert({ patient_id: patientId, height_cm: heightCm }, { onConflict: 'patient_id' })
  if (error) {
    console.warn('[account] height save failed:', error.message)
    notifySaveFailed()
    return false
  }
  return true
}

/**
 * Weight, the way onboarding saves it: the baseline the heart-failure
 * "Rule of 2" compares against (patient_clinical.baseline_weight_kg) plus a
 * point on the weight trend (weight_entries).
 */
export async function saveWeight(patientId: string, weightKg: number): Promise<boolean> {
  const { error } = await supabase
    .from('patient_clinical')
    .upsert({ patient_id: patientId, baseline_weight_kg: weightKg }, { onConflict: 'patient_id' })
  if (error) {
    console.warn('[account] baseline weight save failed:', error.message)
    notifySaveFailed()
    return false
  }
  const { error: entryError } = await supabase
    .from('weight_entries')
    .insert({ patient_id: patientId, weight_kg: weightKg })
  if (entryError) console.warn('[account] weight entry save failed:', entryError.message)
  return true
}
