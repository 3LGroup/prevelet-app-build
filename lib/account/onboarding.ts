/**
 * Individual onboarding (File 01 §02) — the answers being collected, and the
 * one save at the end.
 *
 * Everything is saved together at the end, as before: AuthGuard treats setup
 * as complete the moment date_of_birth + mobility_status + cognitive_status
 * are in the STORE, and would jump to the bracelet screen mid-flow. So the
 * save writes to the database but does NOT refresh the store; the screen
 * calls fetchPatient() only when the person leaves "Your account is ready."
 *
 * The tier / risk calculation and the recent-events logic are exactly the
 * previous onboarding's (calculateInitialRisk → monitoring tier → next
 * check-in; one patient_event per reported admission / ED visit / fall).
 */
import { supabase } from '../supabase'
import { createMedication } from '../meds/api'
import type { MedicationDraft } from '../meds/courses'
import {
  calculateInitialRisk,
  getCheckInDays,
  riskTierToMonitoringTier,
} from '../risk-engine'
import { createPatientEvent } from '../event-manager'
import { deviceTimeZone, localDateKey, parseDateKey } from '../dates'
import { LANG, t } from '../i18n'
import type {
  MobilityStatus, CognitiveStatus, PatientEventType, MedicationFrequency, Patient, Profile, MenstrualStatus,
} from '../../types/database'
import type { ActivityLevel, MonitoringPurpose, SharingIntent } from './options'
import { mobilityChosen } from './options'
import { asksMenstrualStatus } from './menstrual'
import { DIALYSIS, withDialysis } from '../../supabase/functions/_shared/review/conditions'

/** A medicine added in onboarding with the same Add Medication screen as the account
 *  (founder, 25 Nov 2026: "it should be the exact logging screen as when I'm in the account"). */
export interface OnboardingMed {
  key: string
  draft: MedicationDraft
  source: 'manual' | 'search' | 'scan'
}

export interface DraftMed {
  key: string
  name: string
  dose: string
  /** "Only when needed" (PRN): no times, no reminders. */
  asNeeded: boolean
  /** 'HH:MM', 1–3 of them for a daily medicine. */
  times: string[]
}

export interface OnboardingDraft {
  // 1 · about you
  legalName: string
  preferredName: string
  dob: Date | null
  gender: string
  /** OB_WH01, asked only when gender is female (lib/account/menstrual.ts). */
  menstrualStatus: MenstrualStatus | null
  heightCm: number | null
  weightKg: number | null
  // 2 · reason for monitoring
  purpose: MonitoringPurpose | null
  illnesses: string[]
  otherConditions: string[]
  bloodThinner: boolean
  dialysis: boolean
  recentAdmission: boolean
  recentED: boolean
  recentFall: boolean
  fallInjury: boolean
  // 3 · medications
  takesMeds: boolean | null
  meds: OnboardingMed[]
  // 4 · mobility & activity
  mobility: MobilityStatus | null
  cognitive: CognitiveStatus | null
  activity: ActivityLevel | null
  /** File 05 §6: opt-in, off unless the person turns it on. */
  fallDetection: boolean
  // 5 · insurance & hospitals (optional)
  insurance: string | null
  insuranceOther: string | null
  hospitals: string[]
  // 6 · one last question
  sharing: SharingIntent | null
}

/** Start from whatever is already on the record (a resumed onboarding). */
export function initialDraft(profile: Profile | null, patient: Patient | null): OnboardingDraft {
  return {
    legalName: profile?.name ?? '',
    preferredName: profile?.preferred_name ?? '',
    dob: patient?.date_of_birth ? parseDateKey(patient.date_of_birth.slice(0, 10)) : null,
    gender: patient?.gender ?? '',
    menstrualStatus: patient?.menstrual_status ?? null,
    heightCm: null,
    weightKg: null,
    purpose: patient?.monitoring_purpose ?? null,
    illnesses: withDialysis(patient?.chronic_illnesses, !!patient?.dialysis || !!patient?.chronic_illnesses?.includes(DIALYSIS)),
    otherConditions: patient?.other_conditions ?? [],
    bloodThinner: !!patient?.blood_thinner,
    dialysis: !!patient?.dialysis || !!patient?.chronic_illnesses?.includes(DIALYSIS),
    recentAdmission: false,
    recentED: false,
    recentFall: false,
    fallInjury: false,
    takesMeds: null,
    meds: [],
    // The old assistance answer is asked again (addendum A1, item 13).
    mobility: mobilityChosen(patient?.mobility_status),
    cognitive: patient?.cognitive_status ?? null,
    activity: patient?.activity_level ?? null,
    fallDetection: patient?.fall_detection_enabled ?? false,
    insurance: profile?.insurance_provider ?? null,
    insuranceOther: profile?.insurance_provider_other ?? null,
    hospitals: patient?.preferred_hospitals ?? [],
    sharing: patient?.sharing_intent ?? null,
  }
}

/** Times offered for a daily medicine: every half hour, 5:00 AM – 11:30 PM. */
export const DOSE_TIMES: string[] = Array.from({ length: 38 }, (_, i) => {
  const mins = 5 * 60 + i * 30
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
})

/** Sensible starting times for the 1st, 2nd and 3rd daily dose. */
export const DEFAULT_DOSE_TIMES = ['08:00', '20:00', '14:00']

const FREQUENCY_BY_COUNT: Record<number, MedicationFrequency> = {
  1: 'once_daily', 2: 'twice_daily', 3: 'three_times_daily',
}

/**
 * Which non-repeatable writes already succeeded — kept by the screen across
 * a retry so a second "Finish" never doubles a weight entry, a medicine or
 * an event.
 */
export interface SaveProgress {
  weightEntry?: boolean
  meds?: boolean
  events?: boolean
}

export interface SaveResult {
  ok: boolean
  /** What could not be saved but did not stop setup (shown kindly). */
  warnings: string[]
}

export async function saveOnboarding(
  draft: OnboardingDraft,
  ids: { patientId: string; userId: string },
  progress: SaveProgress,
): Promise<SaveResult> {
  const warnings: string[] = []
  const dateOfBirth = localDateKey(draft.dob!)

  // 1 · the profile: names, language, and insurance if it was answered.
  const { error: profileError } = await supabase.from('profiles').update({
    name: draft.legalName.trim(),
    preferred_name: draft.preferredName.trim() || null,
    language: LANG,
    ...(draft.insurance
      ? { insurance_provider: draft.insurance, insurance_provider_other: draft.insurance === 'other' ? draft.insuranceOther : null }
      : {}),
  }).eq('id', ids.userId)
  if (profileError) {
    console.warn('[onboarding] profile save failed:', profileError.message)
    return { ok: false, warnings }
  }

  // 2 · the patient record, with the initial monitoring tier (unchanged logic).
  // Prevention means no diagnosis is recorded, even if one was ticked and
  // the answer then changed.
  // Dialysis on the list and the dialysis switch are one fact.
  const dialysis = draft.dialysis || (draft.purpose === 'condition' && draft.illnesses.includes(DIALYSIS))
  const illnesses = withDialysis(draft.purpose === 'condition' ? draft.illnesses : [], dialysis)
  const otherConditions = draft.purpose === 'condition' ? draft.otherConditions : []
  const riskResult = calculateInitialRisk({
    dateOfBirth,
    mobilityStatus: draft.mobility as MobilityStatus,
    cognitiveStatus: draft.cognitive as CognitiveStatus,
    bloodThinner: draft.bloodThinner,
    dialysis,
    chronicIllnesses: illnesses,
  })
  const monitoringTier = riskTierToMonitoringTier(riskResult.riskTier)
  const nextCheckIn = new Date()
  nextCheckIn.setDate(nextCheckIn.getDate() + getCheckInDays(monitoringTier))
  nextCheckIn.setHours(9, 0, 0, 0) // Default to 9 AM

  const { error: patientError } = await supabase.from('patients').update({
    date_of_birth: dateOfBirth,
    gender: draft.gender || null,
    // Women only; another gender leaves any earlier answer as it was (never changed automatically, 07.03).
    ...(asksMenstrualStatus(draft.gender) && draft.menstrualStatus ? { menstrual_status: draft.menstrualStatus } : {}),
    mobility_status: draft.mobility,
    cognitive_status: draft.cognitive,
    activity_level: draft.activity,
    fall_detection_enabled: draft.fallDetection,
    monitoring_purpose: draft.purpose,
    chronic_illnesses: illnesses,
    other_conditions: otherConditions,
    blood_thinner: draft.bloodThinner,
    dialysis,
    risk_tier: riskResult.riskTier, // Keep for backward compatibility
    monitoring_tier: monitoringTier,
    baseline_score: riskResult.score,
    total_score: riskResult.score,
    next_check_in: nextCheckIn.toISOString(),
    preferred_hospitals: draft.hospitals,
    sharing_intent: draft.sharing,
    timezone: deviceTimeZone(),
  }).eq('id', ids.patientId)
  if (patientError) {
    console.warn('[onboarding] patient save failed:', patientError.message)
    return { ok: false, warnings }
  }

  // 3 · weight is the heart-failure baseline (patient_clinical) plus the
  // first point on the weight trend; height is optional.
  if (draft.weightKg != null) {
    const { error: wErr } = await supabase.from('patient_clinical').upsert(
      { patient_id: ids.patientId, baseline_weight_kg: draft.weightKg },
      { onConflict: 'patient_id' },
    )
    if (wErr) { console.warn('[onboarding] baseline weight failed:', wErr.message); warnings.push(t('acct.warnWeight')) }
    if (!progress.weightEntry) {
      const { error: eErr } = await supabase.from('weight_entries').insert({ patient_id: ids.patientId, weight_kg: draft.weightKg })
      if (eErr) console.warn('[onboarding] weight entry failed:', eErr.message)
      else progress.weightEntry = true
    }
  }
  if (draft.heightCm != null) {
    const { error: hErr } = await supabase.from('patient_clinical').upsert(
      { patient_id: ids.patientId, height_cm: draft.heightCm },
      { onConflict: 'patient_id' },
    )
    if (hErr) { console.warn('[onboarding] height failed:', hErr.message); warnings.push(t('acct.warnHeight')) }
  }

  // 4 · medicines the person confirmed, one batch.
  if (draft.takesMeds && draft.meds.length > 0 && !progress.meds) {
    // Saved exactly as the account's Add Medication saves them (createMedication).
    try {
      for (const m of draft.meds) await createMedication(ids.patientId, m.draft, m.source)
      progress.meds = true
    } catch (e) {
      console.warn('[onboarding] medications failed:', (e as Error)?.message)
      warnings.push(t('acct.warnMeds'))
    }
  }

  // 5 · recent events — these affect the monitoring tier (unchanged logic).
  if (!progress.events) {
    const eventsToCreate: { type: PatientEventType; notes: string }[] = []
    if (draft.recentAdmission) eventsToCreate.push({ type: 'hospital_admission', notes: 'Reported during onboarding' })
    if (draft.recentED) eventsToCreate.push({ type: 'ed_visit', notes: 'Reported during onboarding' })
    if (draft.recentFall) {
      eventsToCreate.push({ type: draft.fallInjury ? 'fall_with_injury' : 'fall_no_injury', notes: 'Reported during onboarding' })
    }
    let failed = 0
    for (const event of eventsToCreate) {
      const created = await createPatientEvent(ids.patientId, event.type, { notes: event.notes, createdBy: ids.userId })
      if (!created) failed++
    }
    if (failed) warnings.push(t('acct.warnEvents'))
    progress.events = true
  }

  return { ok: true, warnings }
}

/**
 * "Add Glucose to Home?" — written straight to the record WITHOUT refreshing
 * the store (see the note at the top of this file).
 */
export async function saveGlucoseOnHome(patientId: string, value: boolean): Promise<boolean> {
  const { error } = await supabase.from('patients').update({ glucose_on_home: value }).eq('id', patientId)
  if (error) console.warn('[onboarding] glucose_on_home failed:', error.message)
  return !error
}
