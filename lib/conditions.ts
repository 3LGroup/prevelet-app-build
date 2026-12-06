/**
 * A patient's registered conditions, from every place they are recorded.
 *
 * Onboarding stores names in patients.chronic_illnesses / other_conditions;
 * caregivers (and the clinical engine) set flags in patient_clinical
 * (has_diabetes, has_hypertension, …). Features that tailor content to a
 * condition — reminder suggestions, the monthly review's condition questions —
 * must see both, or a patient whose diabetes was set by their caregiver gets
 * no diabetes content.
 */
import { supabase } from './supabase'

const FLAG_NAMES: [string, string][] = [
  ['has_diabetes', 'Diabetes'],
  ['has_hypertension', 'Hypertension'],
  ['has_heart_failure', 'Heart Failure'],
  ['has_ckd', 'Chronic Kidney Disease'],
  ['has_dementia', 'Dementia'],
]

/** Condition names set as clinical flags (English option names). */
export async function clinicalFlagConditions(patientId: string): Promise<string[]> {
  const { data } = await supabase.from('patient_clinical')
    .select('has_diabetes, has_hypertension, has_heart_failure, has_ckd, has_dementia')
    .eq('patient_id', patientId).maybeSingle()
  if (!data) return []
  return FLAG_NAMES.filter(([k]) => (data as any)[k] === true).map(([, name]) => name)
}

/** chronic_illnesses + other_conditions + clinical flags, de-duplicated (case-insensitive). */
export function mergeConditions(...lists: (readonly string[] | null | undefined)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const list of lists) for (const c of list ?? []) {
    const k = c.trim().toLowerCase()
    if (k && !seen.has(k)) { seen.add(k); out.push(c.trim()) }
  }
  return out
}
