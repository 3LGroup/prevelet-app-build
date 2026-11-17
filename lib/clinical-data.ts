/** CRUD + snapshot helpers for the clinical engine, used by the UI. */
import { supabase } from './supabase'
import { runClinicalAssessment } from './clinical-runner'
import { loadClinicalContext } from './clinical-runner'
import { assessPatient, computeTir } from './clinical'
import type { PatientClinical, Hba1cEntry, WeightEntry, WellbeingEntry, Patient } from '../types/database'

export async function getClinicalProfile(patientId: string): Promise<PatientClinical | null> {
  const { data } = await supabase.from('patient_clinical').select('*').eq('patient_id', patientId).maybeSingle()
  return (data as PatientClinical) ?? null
}

export async function upsertClinicalProfile(patientId: string, patch: Partial<PatientClinical>): Promise<PatientClinical | null> {
  const { data, error } = await supabase
    .from('patient_clinical')
    .upsert({ patient_id: patientId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'patient_id' })
    .select()
    .single()
  if (error) { console.error('[clinical-data] upsert profile failed', error); return null }

  // The profile IS the input to tier calculation — conditions, medications and
  // post-discharge state all feed computeCareTier. Without this, adding a
  // diagnosis left monitoring_tier stale until the next vitals reading happened
  // to arrive, so an 80+ multimorbid patient could sit on Tier 1 (weekly)
  // indefinitely. The doc is explicit that tiers escalate automatically on a
  // new event; this is that trigger.
  await reassess(patientId)

  return data as PatientClinical
}

export async function startPostDischarge(patientId: string, surgical: boolean): Promise<void> {
  await upsertClinicalProfile(patientId, {
    post_discharge_active: true,
    post_discharge_at: new Date().toISOString(),
    post_discharge_surgery: surgical,
  })
}

async function reassess(patientId: string) {
  const { data } = await supabase.from('patients').select('*').eq('id', patientId).single()
  if (data) await runClinicalAssessment(data as Patient).catch((e) => console.warn('[clinical-data] reassess failed', e))
}

/** Public recalculation trigger (§9.5) — e.g. after a medication is taken/missed. */
export async function reassessPatient(patientId: string): Promise<void> {
  await reassess(patientId)
}

export async function addHba1c(patientId: string, value_pct: number): Promise<boolean> {
  const { error } = await supabase.from('hba1c_entries').insert({ patient_id: patientId, value_pct })
  if (error) { console.error('[clinical-data] addHba1c failed', error); return false }
  await reassess(patientId)
  return true
}
export async function addWeight(patientId: string, weight_kg: number): Promise<boolean> {
  const { error } = await supabase.from('weight_entries').insert({ patient_id: patientId, weight_kg })
  if (error) { console.error('[clinical-data] addWeight failed', error); return false }
  await reassess(patientId)
  return true
}
export async function addFootCheck(patientId: string, status: 'ok' | 'concern'): Promise<boolean> {
  const { error } = await supabase.from('foot_checks').insert({ patient_id: patientId, status })
  if (error) { console.error('[clinical-data] addFootCheck failed', error); return false }
  await reassess(patientId)
  return true
}
export async function addWoundCheck(patientId: string, status: 'healing_well' | 'redness' | 'swelling' | 'discharge' | 'pain'): Promise<boolean> {
  const { error } = await supabase.from('wound_checks').insert({ patient_id: patientId, status })
  if (error) { console.error('[clinical-data] addWoundCheck failed', error); return false }
  await reassess(patientId)
  return true
}

export async function addWellbeing(patientId: string, score: number): Promise<boolean> {
  const { error } = await supabase.from('wellbeing_entries').insert({ patient_id: patientId, score })
  if (error) { console.error('[clinical-data] addWellbeing failed', error); return false }
  await reassess(patientId)
  return true
}
export async function getRecentWellbeing(patientId: string): Promise<WellbeingEntry[]> {
  const { data } = await supabase.from('wellbeing_entries').select('*').eq('patient_id', patientId).order('measured_at', { ascending: false }).limit(30)
  return (data as WellbeingEntry[]) ?? []
}

export async function getRecentHba1c(patientId: string): Promise<Hba1cEntry[]> {
  const { data } = await supabase.from('hba1c_entries').select('*').eq('patient_id', patientId).order('measured_at', { ascending: false }).limit(6)
  return (data as Hba1cEntry[]) ?? []
}
export async function getRecentWeights(patientId: string): Promise<WeightEntry[]> {
  const { data } = await supabase.from('weight_entries').select('*').eq('patient_id', patientId).order('measured_at', { ascending: false }).limit(14)
  return (data as WeightEntry[]) ?? []
}

/** Read-only snapshot for dashboards: full assessment without writing alerts. */
export async function getClinicalSnapshot(patient: Patient) {
  const ctx = await loadClinicalContext(patient)
  const assessment = assessPatient(ctx)
  const tir = computeTir(ctx)
  return { assessment, tir, context: ctx }
}
