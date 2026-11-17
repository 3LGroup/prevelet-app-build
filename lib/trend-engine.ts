// Weekly vitals trend engine.
//
// The clinical review asked us to catch deterioration through *trends*, not just
// single readings: review the week's vitals, spot a metric moving the wrong way,
// and prompt a real action (a doctor consult) before it becomes an emergency.
//
// This module is pure and side-effect free so it can be unit-tested and reused
// on both the patient and caregiver apps. It compares the recent half of the
// past week against the older half for each vital and reports a direction.

import type { BraceletReading } from '../types/database'

export type TrendDirection = 'improving' | 'stable' | 'worsening' | 'insufficient'

export type TrendMetricKey = 'heart_rate' | 'spo2' | 'systolic' | 'temperature'

export interface MetricTrend {
  key: TrendMetricKey
  /** Patient-friendly metric name, e.g. "blood pressure". */
  label: string
  direction: TrendDirection
  recentAvg: number | null
  olderAvg: number | null
  /** Worsening AND the recent average has drifted into a caution band. */
  concerning: boolean
  /** Short caregiver-facing fragment, e.g. "blood pressure rising". */
  reason: string
  /** Gentle patient-facing line, e.g. "Your blood pressure has been creeping up this week." */
  patientHint: string
}

export interface WeeklyTrend {
  metrics: MetricTrend[]
  /** The subset of metrics flagged as a concerning worsening trend. */
  concerning: MetricTrend[]
  hasConcerningTrend: boolean
  /** Worst direction across all metrics with enough data. */
  overall: TrendDirection
  /** One plain-language line for the patient (no raw numbers). */
  summary: string
}

const WINDOW_DAYS = 7
const MIN_PER_HALF = 3 // need at least this many readings in each half to judge a metric

interface MetricConfig {
  key: TrendMetricKey
  label: string
  read: (r: BraceletReading) => number | null | undefined
  /** Which direction of change is bad. 'up' = rising is worse, 'down' = falling is worse, 'away' = moving away from midpoint. */
  bad: 'up' | 'down' | 'away'
  /** Minimum average change (in the metric's units) to count as a real move, not noise. */
  delta: number
  /** Midpoint used only when bad === 'away' (heart rate). */
  mid?: number
  /** Recent average must be in this caution band for a worsening trend to be "concerning". */
  concerningWhen: (recentAvg: number) => boolean
  risingHint: string
  fallingHint: string
  risingReason: string
  fallingReason: string
}

const METRICS: MetricConfig[] = [
  {
    key: 'spo2',
    label: 'oxygen level',
    read: (r) => r.spo2,
    bad: 'down',
    delta: 2,
    concerningWhen: (a) => a < 95,
    risingHint: 'Your oxygen levels have improved this week.',
    fallingHint: 'Your oxygen levels have dipped a little this week.',
    risingReason: 'oxygen improving',
    fallingReason: 'oxygen falling',
  },
  {
    key: 'systolic',
    label: 'blood pressure',
    read: (r) => r.systolic,
    bad: 'up',
    delta: 8,
    concerningWhen: (a) => a >= 135,
    risingHint: 'Your blood pressure has been creeping up this week.',
    fallingHint: 'Your blood pressure has settled this week.',
    risingReason: 'blood pressure rising',
    fallingReason: 'blood pressure easing',
  },
  {
    key: 'temperature',
    label: 'temperature',
    read: (r) => r.body_temperature,
    bad: 'up',
    delta: 0.4,
    concerningWhen: (a) => a >= 37.5,
    risingHint: "You've been running a little warm this week.",
    fallingHint: 'Your temperature has settled this week.',
    risingReason: 'temperature rising',
    fallingReason: 'temperature easing',
  },
  {
    key: 'heart_rate',
    label: 'heart rate',
    read: (r) => r.heart_rate,
    bad: 'away',
    delta: 8,
    mid: 70,
    concerningWhen: (a) => a > 95 || a < 55,
    risingHint: 'Your heart rate has been more unsettled this week.',
    fallingHint: 'Your heart rate has steadied this week.',
    risingReason: 'heart rate unsettled',
    fallingReason: 'heart rate steadying',
  },
]

function avg(nums: number[]): number {
  return nums.reduce((a, b) => a + b, 0) / nums.length
}

function assessMetric(cfg: MetricConfig, recent: number[], older: number[]): MetricTrend {
  const base: Omit<MetricTrend, 'direction' | 'concerning' | 'reason' | 'patientHint'> = {
    key: cfg.key,
    label: cfg.label,
    recentAvg: recent.length ? avg(recent) : null,
    olderAvg: older.length ? avg(older) : null,
  }

  if (recent.length < MIN_PER_HALF || older.length < MIN_PER_HALF) {
    return { ...base, direction: 'insufficient', concerning: false, reason: '', patientHint: '' }
  }

  const recentAvg = base.recentAvg as number
  const olderAvg = base.olderAvg as number

  let worsening: boolean
  let improving: boolean
  if (cfg.bad === 'away') {
    // Distance from a healthy midpoint growing = worsening (works for both high & low drift).
    const mid = cfg.mid ?? 0
    const recentDist = Math.abs(recentAvg - mid)
    const olderDist = Math.abs(olderAvg - mid)
    worsening = recentDist - olderDist >= cfg.delta
    improving = olderDist - recentDist >= cfg.delta
  } else {
    const delta = recentAvg - olderAvg // + means rising
    const badRising = cfg.bad === 'up'
    worsening = badRising ? delta >= cfg.delta : delta <= -cfg.delta
    improving = badRising ? delta <= -cfg.delta : delta >= cfg.delta
  }

  const direction: TrendDirection = worsening ? 'worsening' : improving ? 'improving' : 'stable'
  const concerning = direction === 'worsening' && cfg.concerningWhen(recentAvg)

  // Reason/hint framed by whether the value rose or fell.
  const rose = recentAvg >= olderAvg
  const reason = direction === 'stable'
    ? ''
    : rose ? cfg.risingReason : cfg.fallingReason
  const patientHint = direction === 'worsening'
    ? (cfg.bad === 'down' ? cfg.fallingHint : cfg.risingHint)
    : direction === 'improving'
      ? (cfg.bad === 'down' ? cfg.risingHint : cfg.fallingHint)
      : ''

  return { ...base, direction, concerning, reason, patientHint }
}

/**
 * Analyse the past week of bracelet readings and report a per-metric trend plus
 * an overall picture. Split point is the midpoint of the window; a metric needs
 * at least MIN_PER_HALF readings in each half to be judged (else 'insufficient').
 */
export function analyzeWeeklyTrend(readings: BraceletReading[], now: Date = new Date()): WeeklyTrend {
  const windowStart = now.getTime() - WINDOW_DAYS * 864e5
  const mid = now.getTime() - (WINDOW_DAYS / 2) * 864e5

  const inWindow = readings.filter((r) => {
    const t = new Date(r.timestamp).getTime()
    return t >= windowStart && t <= now.getTime()
  })

  const metrics = METRICS.map((cfg) => {
    const recent: number[] = []
    const older: number[] = []
    for (const r of inWindow) {
      const v = cfg.read(r)
      if (typeof v !== 'number' || Number.isNaN(v)) continue
      if (new Date(r.timestamp).getTime() >= mid) recent.push(v)
      else older.push(v)
    }
    return assessMetric(cfg, recent, older)
  })

  const judged = metrics.filter((m) => m.direction !== 'insufficient')
  const concerning = metrics.filter((m) => m.concerning)

  let overall: TrendDirection
  if (judged.length === 0) overall = 'insufficient'
  else if (judged.some((m) => m.direction === 'worsening')) overall = 'worsening'
  else if (judged.some((m) => m.direction === 'improving')) overall = 'improving'
  else overall = 'stable'

  return {
    metrics,
    concerning,
    hasConcerningTrend: concerning.length > 0,
    overall,
    summary: buildSummary(overall, concerning),
  }
}

function buildSummary(overall: TrendDirection, concerning: MetricTrend[]): string {
  if (overall === 'insufficient') return 'Not enough readings yet to spot a trend.'
  if (concerning.length > 0) {
    return concerning.length === 1
      ? 'One of your readings has been drifting this week.'
      : 'A few of your readings have been drifting this week.'
  }
  if (overall === 'improving') return 'Your readings are trending nicely this week.'
  return 'Your readings have been steady this week.'
}

/** Caregiver-facing alert reason, e.g. "Worsening trend: blood pressure rising, oxygen falling". */
export function trendAlertReason(trend: WeeklyTrend): string {
  return `Worsening trend: ${trend.concerning.map((m) => m.reason).join(', ')}`
}
