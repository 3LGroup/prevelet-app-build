/**
 * Clinical engine runner — the bridge between Supabase and lib/clinical.
 *
 * loadClinicalContext() assembles a ClinicalContext from the patient's recent
 * data; runClinicalAssessment() runs assessPatient(), persists spec-compliant
 * alerts (with recipient routing), records tier/readmission scores, and feeds
 * the legacy monitoring-tier engine via patient events. Both ingest pipelines
 * (glucose + bracelet) and the manual-entry screens call runClinicalAssessment.
 */
import { V1_SCOPE } from './v1Scope'
import { supabase } from './supabase'
import { broadcastAlert } from './realtime-alerts'
import { assessPatient, ClinicalAssessment, ClinicalContext } from './clinical'
import { reviewAlerts } from './clinical/aiTriage'
import { toMmol } from './clinical/thresholds'
import { createPatientEvent } from './event-manager'
import { loadOverrides } from './clinical/resolveThresholds'
import { getCurrentCoords } from '../services/location'
import type { AlertSeverity, AlertRecipient, Patient } from '../types/database'

const SEV_MAP: Record<string, AlertSeverity> = { info: 'low', warning: 'medium', urgent: 'high', emergency: 'high' }
// §Layer 5 alert levels (Low / Medium / High / Emergency)
const LEVEL_MAP: Record<string, 'low' | 'medium' | 'high' | 'emergency'> = { info: 'low', warning: 'medium', urgent: 'high', emergency: 'emergency' }
const GLUCOSE_TAG: Record<string, string> = { fasting: 'fasting', pre_meal: 'fasting', post_meal: 'post_meal', bedtime: 'random', exercise: 'random', random: 'random' }

function ageFrom(dob: string | null | undefined): number | null {
  if (!dob) return null
  const d = new Date(dob)
  if (isNaN(d.getTime())) return null
  return Math.floor((Date.now() - d.getTime()) / (365.25 * 864e5))
}

/** Booster keys observed in the last 7 days (from prior alerts), for tier scoring continuity. */
async function recentBoosters(patientId: string): Promise<string[]> {
  const since = new Date(Date.now() - 7 * 864e5).toISOString()
  const { data } = await supabase
    .from('alerts')
    .select('reason, created_at')
    .eq('patient_id', patientId)
    .gte('created_at', since)
  const map: Record<string, string> = {
    glucose_critical_low: 'hypoEpisode', glucose_low: 'hypoEpisode',
    bp_crisis: 'htnUrgency', bp_urgency: 'htnUrgency',
    hf_spo2_emergency: 'spo2Under90', hf_spo2_urgent: 'spo2Under90',
    fall: 'fallDetected', dementia_fall: 'fallDetected', anticoag_fall: 'fallDetected',
    adherence_physician: 'missed3Meds', adherence_caregiver: 'missed3Meds',
    bp_variability_high: 'bpVariabilityHigh',
    hf_weight_7d: 'weightGainHf', hf_weight_2d: 'weightGainHf', hf_weight_1d: 'weightGainHf',
    geofence_night_exit: 'geofenceNightExit', geofence_exit: 'geofenceNightExit',
    news2_critical: 'news2High', news2_elevated: 'news2Medium',
  }
  const out: string[] = []
  for (const row of data ?? []) {
    const code = (row.reason ?? '').split('|')[0].trim()
    if (map[code]) out.push(map[code])
  }
  return out
}

export async function loadClinicalContext(patient: Patient): Promise<ClinicalContext> {
  const id = patient.id
  const now = new Date().toISOString()
  const since14 = new Date(Date.now() - 14 * 864e5).toISOString()
  const since7 = new Date(Date.now() - 7 * 864e5).toISOString()

  // 6-month and 48-hour windows for the readmission-risk inputs below.
  const since6mo = new Date(Date.parse(now) - 182 * 86400e3).toISOString()
  const since48h = new Date(Date.parse(now) - 48 * 3600e3).toISOString()

  const [clinicalQ, glucoseQ, braceletQ, weightQ, hba1cQ, footQ, woundQ, medsQ, medLogsQ, wellbeingQ, admissionQ, ackQ] = await Promise.all([
    supabase.from('patient_clinical').select('*').eq('patient_id', id).maybeSingle(),
    supabase.from('glucose_readings').select('value_mgdl, context, measured_at').eq('patient_id', id).gte('measured_at', since14).order('measured_at', { ascending: false }),
    supabase.from('bracelet_readings').select('systolic, diastolic, spo2, heart_rate, body_temperature, activity, fall_detected, position, timestamp').eq('patient_id', id).eq('quality', 'reliable').gte('timestamp', since7).order('timestamp', { ascending: false }),
    supabase.from('weight_entries').select('weight_kg, measured_at').eq('patient_id', id).order('measured_at', { ascending: false }).limit(30),
    supabase.from('hba1c_entries').select('value_pct, measured_at').eq('patient_id', id).order('measured_at', { ascending: false }).limit(8),
    supabase.from('foot_checks').select('status, measured_at').eq('patient_id', id).order('measured_at', { ascending: false }).limit(4),
    supabase.from('wound_checks').select('status, measured_at').eq('patient_id', id).order('measured_at', { ascending: false }).limit(4),
    supabase.from('medications').select('name, drug_class').eq('patient_id', id).eq('status', 'active'),
    supabase.from('medication_logs').select('status, scheduled_time').eq('patient_id', id).order('scheduled_time', { ascending: false }).limit(20),
    supabase.from('wellbeing_entries').select('score, measured_at').eq('patient_id', id).gte('measured_at', since7).order('measured_at', { ascending: false }),
    // Readmission scoring input: any hospital admission in the last 6 months.
    supabase.from('patient_events').select('id')
      .eq('patient_id', id).eq('event_type', 'hospital_admission')
      .gte('created_at', since6mo).limit(1),
    // Readmission scoring input: has ANY caregiver engaged in the last 48h?
    supabase.from('alerts').select('id')
      .eq('patient_id', id).not('acknowledged_at', 'is', null)
      .gte('acknowledged_at', since48h).limit(1),
  ])

  const c = (clinicalQ.data ?? {}) as any
  const overrides = await loadOverrides(id)
  const profile: ClinicalContext['profile'] = {
    has_diabetes: !!c.has_diabetes, has_hypertension: !!c.has_hypertension,
    has_heart_failure: !!c.has_heart_failure, has_ckd: !!c.has_ckd, has_dementia: !!c.has_dementia,
    ckd_stage: c.ckd_stage ?? null, egfr: c.egfr ?? null, on_anticoagulant: !!c.on_anticoagulant,
    lives_alone: !!c.lives_alone, baseline_weight_kg: c.baseline_weight_kg ?? null,
    safe_zone_lat: c.safe_zone_lat ?? null, safe_zone_lng: c.safe_zone_lng ?? null,
    safe_zone_radius_m: c.safe_zone_radius_m ?? null, night_start: c.night_start ?? null, night_end: c.night_end ?? null,
    post_discharge_active: !!c.post_discharge_active, post_discharge_at: c.post_discharge_at ?? null,
    post_discharge_surgery: !!c.post_discharge_surgery,
  }

  const bracelet = braceletQ.data ?? []
  const bp = bracelet.filter((r: any) => r.systolic != null && r.diastolic != null)
    .map((r: any) => ({ sys: r.systolic, dia: r.diastolic, at: r.timestamp, position: r.position ?? undefined }))
  const spo2 = bracelet.filter((r: any) => r.spo2 != null).map((r: any) => ({ v: r.spo2, at: r.timestamp }))
  const hr = bracelet.filter((r: any) => r.heart_rate != null).map((r: any) => ({ v: r.heart_rate, at: r.timestamp }))
  const temp = bracelet.filter((r: any) => r.body_temperature != null).map((r: any) => ({ v: r.body_temperature, at: r.timestamp }))
  const lastActive = bracelet.find((r: any) => r.activity && r.activity !== 'still' && r.activity !== 'sleeping')
  const recentFall = bracelet.some((r: any) => r.fall_detected && (Date.now() - new Date(r.timestamp).getTime()) < 60 * 60 * 1000)

  // Geofence needs a live fix; only fetch it for dementia patients with a safe zone configured.
  let location: { lat: number; lng: number; at: string }[] | undefined
  if (profile.has_dementia && profile.safe_zone_lat != null) {
    const coords = await getCurrentCoords().catch(() => null)
    if (coords) location = [{ lat: coords.latitude, lng: coords.longitude, at: now }]
  }

  // consecutive missed doses (most recent first, stop at first non-missed)
  let missedDoseStreak = 0
  for (const l of (medLogsQ.data ?? []) as any[]) { if (l.status === 'missed') missedDoseStreak++; else break }

  return {
    now,
    age: ageFrom(patient.date_of_birth),
    // Height feeds BMI, which drives the profile risk modifiers
    // (lib/clinical/riskModifiers.ts). `select('*')` above tolerates the column
    // being absent, so this is null until migration 20260817000000 is applied —
    // at which point the modifiers pick up the BMI half automatically with no
    // further code change. Age-only adjustment applies in the meantime.
    heightCm: c.height_cm ?? null,
    // Caregiver threshold overrides, resolved once per assessment. Absent for
    // the vast majority of patients, in which case every th() lookup returns
    // the documented default.
    thresholds: overrides,
    profile,
    glucoseMmol: (glucoseQ.data ?? []).map((r: any) => ({ v: toMmol(r.value_mgdl), at: r.measured_at, tag: GLUCOSE_TAG[r.context] ?? 'random' })),
    bp, spo2, hr, temp,
    weights: (weightQ.data ?? []).map((r: any) => ({ kg: r.weight_kg, at: r.measured_at })),
    hba1c: (hba1cQ.data ?? []).map((r: any) => ({ pct: r.value_pct, at: r.measured_at })),
    footChecks: (footQ.data ?? []).map((r: any) => ({ status: r.status, at: r.measured_at })),
    woundChecks: (woundQ.data ?? []).map((r: any) => ({ status: r.status, at: r.measured_at })),
    wellbeing: (wellbeingQ.data ?? []).map((r: any) => ({ score: r.score, at: r.measured_at })),
    meds: (medsQ.data ?? []).map((r: any) => ({ name: r.name, drug_class: r.drug_class ?? null })),
    missedDoseStreak,
    lastMovementAt: lastActive?.timestamp ?? null,
    lastDeviceContactAt: bracelet[0]?.timestamp ?? null,
    location,
    recentFall,
    // Both feed readmission risk (lib/clinical/readmission.ts). They were
    // declared on ClinicalContext but never populated, so the score was
    // silently understating risk by up to 25 points on every patient.
    priorAdmission6mo: (admissionQ.data ?? []).length > 0,
    caregiverInactive48h: (ackQ.data ?? []).length === 0,
  }
}

/**
 * Don't re-raise a clinical alert while the same one is still open and unseen —
 * whatever its age. (A 6-hour window let "HbA1c test due" pile up 17 times.)
 */
async function alreadyOpen(patientId: string, code: string): Promise<boolean> {
  const { data } = await supabase
    .from('alerts')
    .select('id')
    .eq('patient_id', patientId)
    .eq('state', 'open')
    .eq('acknowledged', false)
    .like('reason', `${code} |%`)
    .limit(1)
  return (data ?? []).length > 0
}

/** Recent alert history, so the AI review can judge caregiver fatigue. */
async function recentAlertSummary(patientId: string) {
  const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString()
  const { data } = await supabase
    .from('alerts')
    .select('reason, severity, created_at, acknowledged')
    .eq('patient_id', patientId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(25)
  return (data ?? []).map((r: any) => ({
    code: String(r.reason ?? '').split(' | ')[0],
    severity: String(r.severity ?? ''),
    at: r.created_at,
    acknowledged: Boolean(r.acknowledged),
  }))
}

/**
 * Findings the engine computes (they still feed the tier and the clinical
 * view) but never stores as an alert of its own:
 *  - falls: the two-stage path (pending → "Are you okay?" → 0:30) owns them;
 *    an extra open alert here reached caregivers before the wearer could answer
 *  - NEWS2: stored as a score, never an alert (File 06 §2)
 *  - band removed: the single 24-hour monitoring-gap notice owns it (File 06 §3)
 */
const NOT_AN_ALERT = new Set(['fall', 'dementia_fall', 'anticoag_fall', 'news2_critical', 'news2_elevated', 'device_removed'])

export async function runClinicalAssessment(patient: Patient): Promise<ClinicalAssessment> {
  const ctx = await loadClinicalContext(patient)
  const prior = await recentBoosters(patient.id)
  const result = assessPatient(ctx, prior)
  // Not in V1 (lib/v1Scope.ts): condition findings are computed but never raised as alerts.
  if (!V1_SCOPE.conditionFindings) result.alerts = []

  // ── Alert mode: who decides whether these alerts reach the caregiver ──────
  // 'algorithmic' (default) keeps the engine's own decision. 'ai' sends the
  // whole picture to the ai-triage function for review; that review can add or
  // escalate freely, may quiet only info/warning findings, and falls back to
  // these exact alerts on any error. See lib/clinical/aiTriage.ts.
  const triage = await reviewAlerts({
    patientId: patient.id,
    mode: (patient as any).alert_mode,
    context: ctx,
    thresholds: await loadOverrides(patient.id),
    news2: result.news2,
    engineAlerts: result.alerts,
    recentAlerts: await recentAlertSummary(patient.id),
  })
  if (triage.mode === 'ai') {
    result.alerts = triage.alerts
    if (triage.suppressed.length || triage.escalated.length) {
      console.info(`[clinical] AI review: quieted ${triage.suppressed.length}, raised ${triage.escalated.length}`)
    }
  } else if (triage.fallbackReason) {
    console.warn(`[clinical] AI review unavailable (${triage.fallbackReason}); using the engine's alerts`)
  }

  // §Layer 5: Admission Mode silences routine alerts — but EMERGENCY always fires.
  const admitted = patient.state === 'admitted'

  // ── Persist alerts (deduped) with recipient routing + Layer-5 level ───────
  for (const al of result.alerts) {
    if (NOT_AN_ALERT.has(al.code)) continue
    if (admitted && al.severity !== 'emergency') continue // silence routine alerts in Admission Mode
    // foot/hba1c/wound "due" nudges and info-to-patient items shouldn't spam caregivers
    if (await alreadyOpen(patient.id, al.code)) continue
    // The alerts table constrains recipient to patient|caregiver|emergency
    // (migration 20260621000000). Anything outside that set is REJECTED by the
    // database and the alert is lost silently — so clamp here rather than
    // trusting the caller. When a 'physician' recipient is added, relax the
    // CHECK constraint in the same migration that widens this list.
    const ALLOWED: AlertRecipient[] = ['patient', 'caregiver', 'emergency']
    const raw = al.recipient as AlertRecipient
    const recipient: AlertRecipient = ALLOWED.includes(raw) ? raw : 'caregiver'
    if (recipient !== raw) {
      console.warn(`[clinical] recipient "${raw}" not permitted by the alerts CHECK constraint; routed to caregiver (${al.code})`)
    }
    // File 06 notification contract: the engine's findings are in-app
    // information (the caregiver's Alerts list, the patient detail). Automatic
    // pushes come only from the V1 rules — HR/BP in bracelet-ingest, glucose in
    // glucose-ingest — and the Level 3 workflow is for sensor falls alone.
    const v1Recipient: AlertRecipient = recipient === 'emergency' ? 'caregiver' : recipient
    const rawLevel = LEVEL_MAP[al.severity]
    const level = rawLevel === 'emergency' ? 'high' : rawLevel
    const { error: insErr } = await supabase.from('alerts').insert({
      patient_id: patient.id,
      severity: SEV_MAP[al.severity],
      reason: `${al.code} | ${al.message}`,
      acknowledged: false,
      state: 'open',
      recipient: v1Recipient,
      level,
      category: 'routine',
      source: 'clinical',
      push: false,
    })
    if (!insErr && v1Recipient !== 'patient') {
      await broadcastAlert({ patient_id: patient.id, severity: SEV_MAP[al.severity], reason: al.message, recipient: v1Recipient, level, push: false })
    }
  }

  // ── Persist clinical tier + readmission + care tier on the patient row ─────
  await supabase.from('patients').update({
    clinical_tier_score: result.tier.score,
    readmission_score: result.readmission?.score ?? null,
    care_tier: result.careTier.tier,
    news2_score: result.news2.total,
  }).eq('id', patient.id)

  // ── Feed legacy monitoring-tier engine for RED-tier clinical states ───────
  if (V1_SCOPE.riskScoring && result.tier.tier === 3) {
    await createPatientEvent(patient.id, 'moderate_symptom', { notes: `Clinical RED tier (score ${result.tier.score})` }).catch(() => {})
  }

  return result
}
