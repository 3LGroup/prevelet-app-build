/**
 * NEWS2 — National Early Warning Score 2 (Royal College of Physicians / NHS England).
 * The "always-on" cross-condition deterioration substrate that sits UNDER the
 * condition-specific override modules (App Clinical Layer Resources §1).
 *
 * Source: https://www.rcplondon.ac.uk/projects/outputs/national-early-warning-score-news-2
 * Bands per "Vitals Threshold Reference" (App Clinical Layer): Normal / Watch / Urgent.
 *
 * Engineering rules (from the source doc):
 *  - Score each parameter 0–3, then aggregate.
 *  - A single parameter scoring 3 triggers urgent review REGARDLESS of total.
 *  - Aggregate ≥5 = urgent clinical response; ≥7 = emergency/critical.
 *
 * NOTE: the wearable/simulator supplies SpO₂, HR, systolic BP and temperature.
 * Respiratory rate, supplemental-O₂ and consciousness (ACVPU) are not sensed, so
 * the score is a PARTIAL NEWS2 (flagged via `partial`) — honest about coverage.
 */

export interface News2Inputs {
  respRate?: number | null       // breaths/min
  spo2?: number | null           // %
  onSupplementalO2?: boolean | null
  systolic?: number | null       // mmHg
  heartRate?: number | null      // bpm
  temperature?: number | null    // °C
  newConfusion?: boolean | null  // ACVPU != Alert
}

// Per-parameter NEWS2 points (0..3). Null when the parameter isn't available.
const rr = (v?: number | null) => v == null ? null : v <= 8 ? 3 : v <= 11 ? 1 : v <= 20 ? 0 : v <= 24 ? 2 : 3
const spo2 = (v?: number | null) => v == null ? null : v <= 91 ? 3 : v <= 93 ? 2 : v <= 95 ? 1 : 0   // NEWS2 Scale 1
const o2 = (on?: boolean | null) => on == null ? null : on ? 2 : 0
const sbp = (v?: number | null) => v == null ? null : v <= 90 ? 3 : v <= 100 ? 2 : v <= 110 ? 1 : v <= 219 ? 0 : 3
const hr = (v?: number | null) => v == null ? null : v <= 40 ? 3 : v <= 50 ? 1 : v <= 90 ? 0 : v <= 110 ? 1 : v <= 130 ? 2 : 3
const temp = (v?: number | null) => v == null ? null : v <= 35.0 ? 3 : v <= 36.0 ? 1 : v <= 38.0 ? 0 : v <= 39.0 ? 1 : 2
const cons = (confused?: boolean | null) => confused ? 3 : 0

export type News2Band = 'none' | 'low' | 'medium' | 'high'

export interface News2Result {
  total: number
  band: News2Band
  anyThree: boolean            // single parameter scored 3 → urgent regardless of total
  parts: Record<string, number | null>
  abnormal: string[]           // human labels of parameters that scored ≥1
  availableCount: number       // of the 5 sensed params present
  partial: boolean
}

const LABEL: Record<string, string> = {
  respRate: 'respiratory rate', spo2: 'oxygen', o2: 'supplemental O₂',
  systolic: 'blood pressure', heartRate: 'heart rate', temperature: 'temperature',
  consciousness: 'consciousness',
}

export function computeNews2(i: News2Inputs): News2Result {
  const parts: Record<string, number | null> = {
    respRate: rr(i.respRate),
    spo2: spo2(i.spo2),
    o2: o2(i.onSupplementalO2),
    systolic: sbp(i.systolic),
    heartRate: hr(i.heartRate),
    temperature: temp(i.temperature),
    consciousness: cons(i.newConfusion),
  }
  const measured = Object.values(parts).filter((v): v is number => v != null)
  const total = measured.reduce((a, b) => a + b, 0)
  const anyThree = measured.some((v) => v === 3)
  // Aggregate response bands (RCP): ≥7 high, 5–6 medium; single-param-3 → medium too.
  const band: News2Band = total >= 7 ? 'high' : (total >= 5 || anyThree) ? 'medium' : total >= 1 ? 'low' : 'none'
  const abnormal = Object.entries(parts).filter(([, v]) => (v ?? 0) >= 1).map(([k]) => LABEL[k] || k)
  const availableCount = [i.respRate, i.spo2, i.systolic, i.heartRate, i.temperature].filter((v) => v != null).length
  return { total, band, anyThree, parts, abnormal, availableCount, partial: availableCount < 5 }
}
