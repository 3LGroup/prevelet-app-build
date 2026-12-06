/**
 * Shared "process one glucose reading" pipeline on the phone.
 *
 * The Bluetooth meter (hooks/useGlucoseMeter, source 'bgm'), manual entry ('manual')
 * and the CGM simulator ('cgm', 'Simulated CGM') feed through here: insert reading ->
 * evaluate -> raise + broadcast caregiver alerts. A real CGM does not come through the
 * phone: the server's cgm-ingest stores it and raises the same urgent notice.
 *
 * Who is told follows the founder's 6 Dec 2026 answer and the V1 backend spec 2.4
 * (lib/clinical/v1Rules): a meter or CGM reading below 54 or at 300 mg/dL and above
 * tells the individual and the caregivers at once, on the first reading; a manual
 * entry never notifies anyone (documentation, with source, time and author). The
 * source is the reading_type, which the database checks (migration
 * 20261206090000_glucose_sources). Never a Level 3 workflow.
 */
import { hasOpenSimilarAlert } from './alert-dedupe'
import { supabase } from './supabase'
import { broadcastAlert } from './realtime-alerts'
import { requestAlertDelivery } from './alert-delivery'
import { evaluateGlucose } from './glucose'
import { runClinicalAssessment } from './clinical-runner'
import { createPatientEvent, recalculatePatientTier } from './event-manager'
import { classifyGlucose, isHistoricalEntry } from './clinical/v1Rules'
import { glucoseSourceKind, sourceNotifies } from './glucose/sources'
import { V1_SCOPE } from './v1Scope'
import { notificationService } from '../services/notifications'
import { t } from './i18n'
import type { Patient, GlucoseTrend, GlucoseReadingType, GlucoseContext, GlucoseSettings } from '../types/database'

export interface GlucoseReadingInput {
  value_mgdl: number
  trend?: GlucoseTrend | null
  reading_type?: GlucoseReadingType
  context?: GlucoseContext | null
  source?: string | null
  measured_at?: string
}

export async function processGlucoseReading(patient: Patient, input: GlucoseReadingInput) {
  const kind = glucoseSourceKind(input.reading_type ?? 'manual')
  const reading = {
    patient_id: patient.id,
    value_mgdl: input.value_mgdl,
    trend: kind === 'manual' ? null : input.trend ?? null,
    reading_type: kind,
    context: input.context ?? null,
    // A manual row always says 'manual'; a device row names its device.
    source: kind === 'manual' ? 'manual' : input.source ?? null,
    measured_at: input.measured_at ?? new Date().toISOString(),
  }

  const { data: inserted, error } = await supabase
    .from('glucose_readings')
    .insert(reading)
    .select()
    .single()
  if (error) {
    // The meter re-sent a reading it had sent before (same meter, same time):
    // already saved, and never a new urgent event (spec 2.4).
    if ((error as { code?: string }).code === '23505' && kind !== 'manual') {
      return { reading: null, duplicate: true as const, v1: classifyGlucose(reading.value_mgdl, { historical: true }) }
    }
    console.error('[glucose-ingest] insert failed:', error)
    throw error
  }

  // Load this patient's thresholds (fall back to defaults inside evaluateGlucose)
  const { data: settings } = await supabase
    .from('glucose_settings')
    .select('*')
    .eq('patient_id', patient.id)
    .maybeSingle()

  // The display status (in range / low / high against the patient's own
  // targets) — kept for the screens that colour readings.
  const result = evaluateGlucose(reading.value_mgdl, reading.trend, settings as GlucoseSettings | null)

  // Spec 2.4 decides who hears about it. A reading for an earlier time (entered or
  // synced late, so stale) is interpreted but never alerts as "happening now".
  const measuredAt = new Date(reading.measured_at)
  const historical = isHistoricalEntry(measuredAt)
  const v1 = classifyGlucose(reading.value_mgdl, { historical })
  // Manual entries remain documentation only: no alert, no push (founder, 6 Dec 2026).
  const fromDevice = sourceNotifies(kind)

  // Urgent: the individual and the caregivers at once, on the first eligible
  // reading. One notice per unresolved event: not again while it is still open
  // (no fixed six-hour block).
  if (v1.caregiverFyi && fromDevice) {
    const reason = `${v1.band} | Blood glucose ${Math.round(reading.value_mgdl)} mg/dL (${kind === 'cgm' ? 'sensor' : 'meter'})`
    if (!(await hasOpenSimilarAlert(patient.id, reason))) {
      const { error: alertErr } = await supabase.from('alerts').insert({
        patient_id: patient.id,
        severity: v1.severity,
        reason,
        acknowledged: false,
        state: 'open',
        recipient: 'caregiver',
        source: 'vital',
        push: true,
      })
      if (!alertErr) {
        await broadcastAlert({ patient_id: patient.id, severity: v1.severity, reason })
        requestAlertDelivery()
      }
    }
  }

  // The wearer: an urgent sensor reading gets a push; a manual entry is
  // interpreted on screen where it was typed. Regular range-change notices
  // wait for V1_SCOPE.glucoseRangeTransitions.
  if (v1.wearerPush && v1.wearerKey && fromDevice) {
    notificationService.notify({
      identifier: `glucose:${v1.band}`,
      title: t('home.bloodGlucose'),
      body: t(v1.wearerKey),
      data: { type: 'glucose' },
    }).catch(() => {})
  }

  // Urgent bands feed the monitoring-tier engine (off in V1) as a symptom event.
  if (V1_SCOPE.riskScoring && !historical && v1.response === 'urgent') {
    await createPatientEvent(patient.id, 'moderate_symptom', {
      notes: `Glucose ${Math.round(reading.value_mgdl)} mg/dL (${v1.band})`,
    })
    await recalculatePatientTier(patient.id)
  }

  // Clinical engine: TIR, cross-condition and tier scoring (its findings stay
  // in-app — see clinical-runner). Skipped for back-dated entries.
  // Not awaited: the person sees their interpretation at once; the engine's
  // findings are in-app information that can land a moment later.
  if (!historical) {
    runClinicalAssessment(patient).catch((e) => console.warn('[glucose-ingest] clinical assessment failed:', e))
  }

  return { reading: inserted, ...result, v1 }
}

