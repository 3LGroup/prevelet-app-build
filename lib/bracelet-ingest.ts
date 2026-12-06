/**
 * Shared "process one bracelet reading" pipeline.
 *
 * The dev simulator (hooks/useBraceletSimulator.ts) and the REAL band
 * (hooks/useBraceletDevice.ts) both produce a reading and need the same downstream
 * behaviour: insert -> evaluate risk -> update tier -> raise + broadcast alerts ->
 * create patient events -> recalculate monitoring tier. This centralises that so a
 * real band reading (H59 or VB10) drives the exact same dashboard/alerts/caregiver flow as the
 * simulator did.
 */
import { V1_SCOPE } from './v1Scope'
import { supabase } from './supabase'
import { broadcastAlert } from './realtime-alerts'
import { hasOpenSimilarAlert } from './alert-dedupe'
import { evaluateRisk } from './risk-engine'
import { runClinicalAssessment } from './clinical-runner'
import { createPatientEvent, recalculatePatientTier } from './event-manager'
import { getCurrentCoords } from '../services/location'
import { SAFETY } from '../constants/safety'
import {
  classifyRestingHr, classifyBp, classifyTemperature, classifySpo2, readingQuality, type VitalResponse,
} from './clinical/v1Rules'
import { notificationService } from '../services/notifications'
import { t } from './i18n'
import { requestAlertDelivery } from './alert-delivery'
import { enqueueReadings, flushReadingQueue } from './readingQueue'
import { isTransientError, newHistoryPoints, HISTORY_VITALS, type HistoryPoint, type SavedRow } from './bands/history'
import type { Patient, Activity, Location } from '../types/database'

const isFallAlert = (reason: string) => /fall/i.test(reason)

export interface DeviceReadingInput {
  heart_rate: number | null
  activity?: Activity | null
  fall_detected?: boolean
  body_temperature?: number | null
  location?: Location | null
  systolic?: number | null
  diastolic?: number | null
  spo2?: number | null
  sleep_minutes?: number | null
  /** Today's steps so far (a running day total), with the band's distance and calories. */
  steps?: number | null
  distance_m?: number | null
  calories?: number | null
  /** The band's battery when the reading was taken (Profile › My Bracelet shows the latest). */
  battery_pct?: number | null
  /** Bluetooth name of the band that sent it (e.g. "MF91 PRO"), so bands under test never mix. */
  device_name?: string | null
  timestamp?: string
}

/** Readings close enough in time to confirm (or not) an extreme estimate. */
const RECHECK_WINDOW_MIN = 30

type Metric = 'hr' | 'sys' | 'temp' | 'spo2'
const COLUMN: Record<Metric, 'heart_rate' | 'systolic' | 'body_temperature' | 'spo2'> = {
  hr: 'heart_rate', sys: 'systolic', temp: 'body_temperature', spo2: 'spo2',
}

/**
 * File 06 responses for one reading. Heart rate is read as RESTING: the band
 * reports moving/idle/sleeping, never "exercise", and unknown activity is
 * never assumed to be exercise.
 */
export function v1Responses(r: { heart_rate: number | null; systolic: number | null; diastolic: number | null; body_temperature: number | null; spo2: number | null }) {
  const out: { metric: Metric; value: number; response: VitalResponse }[] = []
  if (r.heart_rate != null) out.push({ metric: 'hr', value: r.heart_rate, response: classifyRestingHr(r.heart_rate) })
  if (r.systolic != null && r.diastolic != null) out.push({ metric: 'sys', value: r.systolic, response: classifyBp(r.systolic, r.diastolic) })
  if (r.body_temperature != null) out.push({ metric: 'temp', value: Number(r.body_temperature), response: classifyTemperature(Number(r.body_temperature), { skin: true }) })
  if (r.spo2 != null) out.push({ metric: 'spo2', value: r.spo2, response: classifySpo2(r.spo2) })
  return out
}

function fyiReason(metric: Metric, r: { heart_rate: number | null; systolic: number | null; diastolic: number | null }, band: string): string {
  if (metric === 'hr') return `${band} | Resting heart rate ${r.heart_rate} bpm (bracelet estimate)`
  return `${band} | Estimated blood pressure ${r.systolic}/${r.diastolic} mmHg (bracelet estimate)`
}

/**
 * Insert a reading and run the full risk/alert/event pipeline.
 * Honest about the H59's limits: it has no fall sensor (fall_detected defaults to
 * false) and we don't yet decode live temperature/location (left null) — so those
 * fields don't fabricate data.
 */
export async function processBraceletReading(patient: Patient, input: DeviceReadingInput) {
  const reading = {
    patient_id: patient.id,
    heart_rate: input.heart_rate ?? null,
    activity: input.activity ?? null,
    fall_detected: input.fall_detected ?? false,
    body_temperature: input.body_temperature ?? null,
    location: input.location ?? null,
    systolic: input.systolic ?? null,
    diastolic: input.diastolic ?? null,
    spo2: input.spo2 ?? null,
    sleep_minutes: input.sleep_minutes ?? null,
    steps: input.steps ?? null,
    distance_m: input.distance_m ?? null,
    calories: input.calories ?? null,
    battery_pct: input.battery_pct ?? null,
    device_name: input.device_name ?? null,
    timestamp: input.timestamp ?? new Date().toISOString(),
  }

  // ── File 06 §3: validate an extreme estimate before treating it as real ──
  const responses = v1Responses(reading)
  const needsCheck = responses.filter((x) => x.response.needsValidation)
  let quality: 'reliable' | 'unverified' = 'reliable'
  let confirmedIds: string[] = []
  if (needsCheck.length) {
    const since = new Date(Date.parse(reading.timestamp) - RECHECK_WINDOW_MIN * 60_000).toISOString()
    const { data: near } = await supabase.from('bracelet_readings')
      .select('id, heart_rate, systolic, body_temperature, spo2, quality, timestamp')
      .eq('patient_id', patient.id).gte('timestamp', since).lte('timestamp', reading.timestamp)
      .order('timestamp', { ascending: false }).limit(6)
    for (const x of needsCheck) {
      const col = COLUMN[x.metric]
      const recent = (near || []).map((n: any) => n[col]).filter((v: any) => v != null).map(Number)
      if (readingQuality(x.value, x.response, recent) === 'unverified') quality = 'unverified'
      else {
        // A re-check that agrees confirms the earlier spike: keep it in trends.
        confirmedIds.push(...(near || [])
          .filter((n: any) => n.quality === 'unverified' && n[col] != null && Math.abs(Number(n[col]) - x.value) <= Math.max(10, x.value * 0.1))
          .map((n: any) => n.id))
      }
    }
  }

  const { data: inserted, error } = await supabase
    .from('bracelet_readings')
    .insert({ ...reading, quality })
    .select()
    .single()
  if (error) {
    // The server is away (1 Dec 2026: the office tunnel was down): keep the reading on the phone
    // and send it later. It is history by then, so nothing below runs for it.
    if (isTransientError(error)) {
      await enqueueReadings([{ ...reading, quality }])
      console.warn('[BraceletDevice] server unreachable, reading queued:', error.message)
    } else {
      console.error('[BraceletDevice] insert failed:', error)
    }
    throw error
  }
  // A save that works: send anything queued while the server was away.
  flushReadingQueue().catch(() => {})
  if (confirmedIds.length) {
    await supabase.from('bracelet_readings').update({ quality: 'reliable' }).in('id', confirmedIds)
  }

  // current tier for comparison (and the live fall-detection choice)
  const { data: latest } = await supabase
    .from('patients')
    .select('risk_tier, fall_detection_enabled')
    .eq('id', patient.id)
    .single()
  const currentRiskTier = latest?.risk_tier || patient.risk_tier
  // Not in V1 (lib/v1Scope.ts): no automatic emergency detection from the band.
  const fallDetection = V1_SCOPE.automaticFallAlerts && ((latest as any)?.fall_detection_enabled ?? patient.fall_detection_enabled ?? true)
  // A reading the band synced late is history: stored and charted, but it
  // raises nothing as if it were happening now (File 05 §8).
  const isCurrent = Date.now() - Date.parse(reading.timestamp) <= SAFETY.READING_CURRENT_MAX_AGE_MIN * 60_000

  const riskResult = evaluateRisk({
    patient: { ...patient, risk_tier: currentRiskTier },
    reading: inserted,
  })

  if (riskResult.newRiskTier !== currentRiskTier) {
    await supabase.from('patients').update({ risk_tier: riskResult.newRiskTier }).eq('id', patient.id)
  }

  // Falls keep the two-stage verification — the only automatic Level 3 path.
  for (const alert of riskResult.alerts) {
    if (!isFallAlert(alert.reason) || !fallDetection || !isCurrent) continue
    // Two-stage fall verification: create a PENDING alert the caregiver does
    // NOT see yet. The wearer is asked "Are you okay?" (see useFallCheck); if
    // they don't respond before escalate_at, a cron / client fallback escalates
    // it to the caregivers. Capture precise GPS at fall time.
    const coords = await getCurrentCoords().catch(() => null)
    const escalateAt = new Date(Date.now() + SAFETY.FALL_WEARER_WINDOW_SEC * 1000)
    await supabase.from('alerts').insert({
      patient_id: patient.id,
      severity: alert.severity,
      reason: alert.reason,
      acknowledged: false,
      state: 'pending',
      category: 'critical',
      source: 'fall_sensor',
      escalate_at: escalateAt.toISOString(),
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      location_accuracy: coords?.accuracy ?? null,
    })
    // No caregiver broadcast yet — the wearer gets the first chance to respond.
  }

  // ── File 06 §1–2: who hears about a RELIABLE reading ─────────────────────
  // An unverified extreme is a quality event only: no push, no alert, not in
  // trends — the next reading confirms it or it stays excluded.
  if (quality === 'reliable' && isCurrent) {
    for (const x of responses) {
      const r = x.response
      // V1 backend spec 2: heart rate, SpO2 and skin temperature never notify. The
      // only wearable notice is the BP verification (BP_ALERT_01), off until the
      // sensor is validated (V1_SCOPE.bpVerificationAlert).
      const bpVerify = V1_SCOPE.bpVerificationAlert && x.metric === 'sys' && r.caregiverFyi
      if (bpVerify) {
        const reason = fyiReason(x.metric, reading, r.band)
        if (!(await hasOpenSimilarAlert(patient.id, reason))) {
          const { error: aErr } = await supabase.from('alerts').insert({
            patient_id: patient.id,
            severity: r.severity,
            reason,
            acknowledged: false,
            state: 'open',
            recipient: 'caregiver',
            source: 'vital',
            push: true,
          })
          if (!aErr) {
            await broadcastAlert({ patient_id: patient.id, severity: r.severity, reason })
            requestAlertDelivery()
          }
        }
      }
      // The wearer's own verification notice, under the same switch.
      if (bpVerify && r.wearerPush && r.wearerKey) {
        notificationService.notify({
          identifier: `vital:${r.band}`,
          title: t('ind.vitalCheckTitle'),
          body: t(r.wearerKey),
          data: { type: 'vital', band: r.band },
        }).catch(() => {})
      }
    }

    // Meaningful vitals feed the monitoring-tier engine (off in V1: no reading is
    // classed as normal or abnormal) as a symptom event.
    const meaningful = V1_SCOPE.riskScoring ? responses.find((x) => x.response.response !== 'record') : undefined
    if (meaningful) {
      await createPatientEvent(patient.id, 'moderate_symptom', {
        notes: `Band reading: ${meaningful.response.band}`,
      })
      await recalculatePatientTier(patient.id)
    }
  }

  // Clinical engine: BP classification, SpO2/HR by condition, dementia/HF/CKD
  // overlays, cross-condition overrides, and risk-tier scoring.
  await runClinicalAssessment(patient).catch((e) => console.warn('[bracelet-ingest] clinical assessment failed:', e))

  return { reading: inserted, alerts: riskResult.alerts, quality, responses }
}

/**
 * Save the readings a band kept by itself (its stored record), all of them, skipping what is
 * already saved for this band (lib/bands/history.ts). They are history: stored and charted, never
 * alerting as if happening now. An extreme value is "unverified" unless a reading of the same
 * vital within 30 minutes agrees, as for live readings. Resolves to the number of new rows; when
 * the server is away the rows wait in the queue (lib/readingQueue.ts).
 */
export async function storeBandHistory(
  patient: Patient, deviceName: string, points: HistoryPoint[], batteryPct: number | null = null,
): Promise<number> {
  if (!points.length) return 0
  const times = points.map((p) => Date.parse(p.at)).filter(Number.isFinite)
  if (!times.length) return 0
  const from = new Date(Math.min(...times)).toISOString()
  const to = new Date(Math.max(...times)).toISOString()
  const { data: saved, error: readErr } = await supabase.from('bracelet_readings')
    .select('timestamp, heart_rate, systolic, spo2, body_temperature')
    .eq('patient_id', patient.id).eq('device_name', deviceName)
    .gte('timestamp', from).lte('timestamp', to)
    .limit(1000)
  if (readErr && !isTransientError(readErr)) throw readErr
  const fresh = newHistoryPoints(points, (saved ?? []) as SavedRow[])
  if (!fresh.length) return 0

  const near = (p: HistoryPoint, k: (typeof HISTORY_VITALS)[number]) => fresh
    .filter((q) => q !== p && q[k] != null && Math.abs(Date.parse(q.at) - Date.parse(p.at)) <= RECHECK_WINDOW_MIN * 60_000)
    .map((q) => Number(q[k]))
  const rows = fresh.map((p) => {
    const r = {
      heart_rate: p.heart_rate ?? null, systolic: p.systolic ?? null, diastolic: p.diastolic ?? null,
      body_temperature: p.body_temperature ?? null, spo2: p.spo2 ?? null,
    }
    let quality: 'reliable' | 'unverified' = 'reliable'
    for (const x of v1Responses(r)) {
      if (readingQuality(x.value, x.response, near(p, COLUMN[x.metric])) === 'unverified') quality = 'unverified'
    }
    return {
      patient_id: patient.id, ...r, activity: null, fall_detected: false, location: null, sleep_minutes: null,
      steps: null, distance_m: null, calories: null, battery_pct: batteryPct, device_name: deviceName,
      timestamp: p.at, quality,
    }
  })

  // Already offline: everything waits in the queue.
  if (readErr) { await enqueueReadings(rows); return 0 }
  let stored = 0
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200)
    const { error } = await supabase.from('bracelet_readings').insert(chunk)
    if (error && isTransientError(error)) { await enqueueReadings(rows.slice(i)); break }
    if (error) { console.warn('[bracelet-ingest] history rows refused:', error.message); continue }
    stored += chunk.length
  }
  if (stored) flushReadingQueue().catch(() => {})
  return stored
}
