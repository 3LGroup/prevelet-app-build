/**
 * Shared "process one glucose reading" pipeline.
 *
 * Both the CGM/meter device hook (hooks/useGlucoseMeter) and manual entry /
 * simulator feed through here: insert reading -> load thresholds -> evaluate ->
 * raise + broadcast caregiver alerts -> (out-of-range) create patient event +
 * recalc monitoring tier. Who is told follows File 06 §2.6 (lib/clinical/v1Rules):
 * below 54 mg/dL and a confirmed ≥300 send ONE caregiver update immediately;
 * everything else is the wearer's own guidance. Never a Level 3 workflow.
 */
import { hasOpenSimilarAlert } from './alert-dedupe'
import { supabase } from './supabase'
import { broadcastAlert } from './realtime-alerts'
import { requestAlertDelivery } from './alert-delivery'
import { evaluateGlucose } from './glucose'
import { runClinicalAssessment } from './clinical-runner'
import { createPatientEvent, recalculatePatientTier } from './event-manager'
import { classifyGlucose, isHistoricalEntry, V1_RULES } from './clinical/v1Rules'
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
  const reading = {
    patient_id: patient.id,
    value_mgdl: input.value_mgdl,
    trend: input.trend ?? null,
    reading_type: input.reading_type ?? 'manual',
    context: input.context ?? null,
    source: input.source ?? 'manual',
    measured_at: input.measured_at ?? new Date().toISOString(),
  }

  const { data: inserted, error } = await supabase
    .from('glucose_readings')
    .insert(reading)
    .select()
    .single()
  if (error) {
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

  // File 06 §2.6 decides who hears about it. A reading entered late for an
  // earlier time is interpreted but never alerts as "happening now"; ≥300 is
  // urgent only when a repeat confirms it.
  const measuredAt = new Date(reading.measured_at)
  const historical = isHistoricalEntry(measuredAt)
  let persistent = false
  if (reading.value_mgdl >= V1_RULES.glucose.veryHigh && !historical) {
    const { data: prior } = await supabase.from('glucose_readings')
      .select('value_mgdl, measured_at').eq('patient_id', patient.id)
      .lt('measured_at', reading.measured_at)
      .gte('measured_at', new Date(measuredAt.getTime() - 3 * 3600_000).toISOString())
      .order('measured_at', { ascending: false }).limit(3)
    persistent = (prior || []).some((r: any) => Number(r.value_mgdl) >= V1_RULES.glucose.veryHigh)
  }
  const v1 = classifyGlucose(reading.value_mgdl, { historical, persistent })

  // ONE urgent informational caregiver update (never Level 3) — and not again
  // while the first is still unseen.
  if (v1.caregiverFyi) {
    const reason = `${v1.band} | Blood glucose ${Math.round(reading.value_mgdl)} mg/dL (${reading.source === 'manual' ? 'manual entry' : 'sensor'})`
    if (!(await hasOpenSimilarAlert(patient.id, reason, 6))) {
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

  // The wearer: a sensor reading that arrives in the background gets a push;
  // a manual entry is interpreted on screen where it was typed.
  if (v1.wearerPush && v1.wearerKey && reading.source !== 'manual') {
    notificationService.notify({
      identifier: `glucose:${v1.band}`,
      title: t('home.bloodGlucose'),
      body: t(v1.wearerKey),
      data: { type: 'glucose' },
    }).catch(() => {})
  }

  // Urgent bands feed the monitoring-tier engine as a symptom event.
  if (!historical && v1.response === 'urgent') {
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

