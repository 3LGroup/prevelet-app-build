/**
 * Glucose helpers — status classification, display, and alert evaluation.
 * Thresholds come from the patient's glucose_settings (mg/dL); sensible
 * ADA-aligned defaults are used when none are configured.
 */
import type {
  GlucoseSettings,
  GlucoseStatus,
  GlucoseTrend,
  AlertSeverity,
} from '../types/database'
import { DEFAULT_GLUCOSE_SETTINGS } from '../types/database'
import { theme } from './theme'
import { t as tr } from './i18n'

export type GlucoseThresholds = Pick<GlucoseSettings, 'low' | 'high' | 'urgent_low' | 'urgent_high'>

export function resolveThresholds(s?: Partial<GlucoseThresholds> | null): GlucoseThresholds {
  return {
    low: s?.low ?? DEFAULT_GLUCOSE_SETTINGS.low,
    high: s?.high ?? DEFAULT_GLUCOSE_SETTINGS.high,
    urgent_low: s?.urgent_low ?? DEFAULT_GLUCOSE_SETTINGS.urgent_low,
    urgent_high: s?.urgent_high ?? DEFAULT_GLUCOSE_SETTINGS.urgent_high,
  }
}

export function glucoseStatus(value: number, s?: Partial<GlucoseThresholds> | null): GlucoseStatus {
  const t = resolveThresholds(s)
  if (value <= t.urgent_low) return 'urgent_low'
  if (value < t.low) return 'low'
  if (value >= t.urgent_high) return 'urgent_high'
  if (value > t.high) return 'high'
  return 'in_range'
}

/** Display labels only. Alert reasons below stay English: they are stored. */
export const STATUS_LABEL: Record<GlucoseStatus, string> = {
  urgent_low: tr('common.glucoseVeryLow'),
  low: tr('common.glucoseLow'),
  in_range: tr('common.glucoseInRange'),
  high: tr('common.glucoseHigh'),
  urgent_high: tr('common.glucoseVeryHigh'),
}

// Tailwind text color class per status (Prevelet palette)
export const STATUS_TEXT_CLASS: Record<GlucoseStatus, string> = {
  urgent_low: 'text-destructive',
  low: 'text-warning',
  in_range: 'text-success',
  high: 'text-warning',
  urgent_high: 'text-destructive',
}

/**
 * Glucose state colours — Apple's system colours, in their "Increase Contrast"
 * variants. These are used for TEXT (the reading itself, the status pill), and
 * the standard systemGreen #34C759 measures ~2.2:1 on the light ground, below
 * even the 3:1 large-text minimum. The accessible variants are Apple's own
 * values for exactly this case, so they stay inside design system v2's rule
 * that status colour is Apple's rather than the brand's.
 */
export const STATUS_HEX: Record<GlucoseStatus, string> = {
  urgent_low: theme.status.redText,   // systemRed, increased contrast
  low: theme.status.orangeText,          // systemOrange, increased contrast
  in_range: theme.status.greenText,     // systemGreen, increased contrast
  high: theme.status.orangeText,
  urgent_high: theme.status.redText,
}

export const TREND_ARROW: Record<GlucoseTrend, string> = {
  rising_fast: '↑↑',
  rising: '↑',
  stable: '→',
  falling: '↓',
  falling_fast: '↓↓',
}

/** mg/dL -> mmol/L (for display when unit = mmoll) */
export function toMmol(mgdl: number): number {
  return Math.round((mgdl / 18) * 10) / 10
}

export function formatGlucose(mgdl: number, unit: 'mgdl' | 'mmoll' = 'mgdl'): string {
  return unit === 'mmoll' ? `${toMmol(mgdl)} mmol/L` : `${Math.round(mgdl)} mg/dL`
}

export interface GlucoseEvalResult {
  status: GlucoseStatus
  alert: { severity: AlertSeverity; reason: string } | null
  isOutOfRange: boolean
  isEmergency: boolean // severe low/high — caregivers notified immediately
}

/**
 * Evaluate a glucose value against thresholds and produce a caregiver alert.
 * A falling-fast trend escalates a "low" to high severity (impending hypo).
 */
export function evaluateGlucose(
  value: number,
  trend: GlucoseTrend | null,
  s?: Partial<GlucoseThresholds> | null
): GlucoseEvalResult {
  const status = glucoseStatus(value, s)
  const v = Math.round(value)
  let alert: GlucoseEvalResult['alert'] = null
  let isEmergency = false

  switch (status) {
    case 'urgent_low':
      alert = { severity: 'high', reason: `Severe low blood sugar: ${v} mg/dL. Fast-acting sugar is needed now` }
      isEmergency = true
      break
    case 'low':
      alert = {
        severity: trend === 'falling_fast' ? 'high' : 'medium',
        reason: `Low blood sugar: ${v} mg/dL${trend === 'falling_fast' ? ' and dropping fast' : ''}`,
      }
      break
    case 'urgent_high':
      alert = { severity: 'high', reason: `Very high blood sugar: ${v} mg/dL` }
      isEmergency = true
      break
    case 'high':
      alert = {
        severity: trend === 'rising_fast' ? 'high' : 'medium',
        reason: `High blood sugar: ${v} mg/dL${trend === 'rising_fast' ? ' and rising fast' : ''}`,
      }
      break
    default:
      alert = null
  }

  return { status, alert, isOutOfRange: status !== 'in_range', isEmergency }
}
