/**
 * Glucose simulator — generates realistic blood-glucose values for dev/testing
 * and for the web build (where BLE isn't available). Mirrors the bracelet
 * simulator's role so the full glucose pipeline can be exercised end-to-end.
 */
import type { GlucoseTrend, GlucoseReadingType, GlucoseContext } from '../types/database'
import { SIMULATED_CGM_SOURCE } from './glucose/sources'

export interface SimGlucoseOptions {
  pattern?: 'normal' | 'low' | 'high'
  context?: GlucoseContext
}

export interface SimGlucoseReading {
  value_mgdl: number
  trend: GlucoseTrend
  reading_type: GlucoseReadingType
  context: GlucoseContext
  source: string
}

const rand = (min: number, max: number) => Math.round(min + Math.random() * (max - min))

const TRENDS: GlucoseTrend[] = ['rising_fast', 'rising', 'stable', 'falling', 'falling_fast']

export function generateGlucoseReading(opts: SimGlucoseOptions = {}): SimGlucoseReading {
  const pattern = opts.pattern ?? 'normal'

  let value: number
  let trend: GlucoseTrend
  switch (pattern) {
    case 'low':
      value = rand(45, 69) // hypo range (some severe)
      trend = Math.random() < 0.5 ? 'falling' : 'falling_fast'
      break
    case 'high':
      value = rand(185, 280) // hyper range (some severe)
      trend = Math.random() < 0.5 ? 'rising' : 'rising_fast'
      break
    default:
      value = rand(80, 150) // healthy range
      trend = TRENDS[rand(1, 3)] // stable-ish
  }

  return {
    value_mgdl: value,
    trend,
    reading_type: 'cgm',
    context: opts.context ?? 'random',
    // The only CGM source a phone may write (migration 20261206090000).
    source: SIMULATED_CGM_SOURCE,
  }
}
