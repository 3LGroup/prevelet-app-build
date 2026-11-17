// Shared "current vitals" helpers, used by BOTH the patient dashboard and the
// caregiver patient-detail so they behave identically.
//
// The MT4 cellular watch sends each vital in its own sparse packet (heart rate,
// then blood pressure, then SpO2, then plain heartbeats carrying only steps +
// battery). So the single newest row is usually missing most vitals. Coalesce a
// window of recent rows into one "current" reading, taking the most recent
// non-null value of each field — the newest row still provides timestamp,
// fall_detected, location, etc. Without this, a heartbeat row blanks every tile.
import type { BraceletReading } from '../types/database'

const COALESCE_FIELDS: (keyof BraceletReading)[] = [
  'heart_rate', 'systolic', 'diastolic', 'spo2', 'body_temperature',
  'steps', 'battery_pct', 'activity', 'distance_m', 'calories',
  'stress_level', 'sleep_minutes',
]

export function coalesceReadings(rows: BraceletReading[] | null): BraceletReading | null {
  if (!rows || rows.length === 0) return null
  // rows arrive newest → oldest; base on the newest, then backfill blank vitals.
  const merged: any = { ...rows[0] }
  for (const field of COALESCE_FIELDS) {
    if (merged[field] == null) {
      const hit = rows.find((r) => (r as any)[field] != null)
      if (hit) merged[field] = (hit as any)[field]
    }
  }
  return merged as BraceletReading
}

// Merge one freshly-inserted reading into the current snapshot (realtime path):
// the newest row wins for identity/context, and each vital carries forward its
// most recent non-null value — so a sparse heartbeat row doesn't blank the vitals.
export function mergeIncoming(prev: BraceletReading | null, incoming: BraceletReading): BraceletReading {
  if (!prev) return incoming
  const merged: any = {
    ...prev,
    id: incoming.id,
    timestamp: incoming.timestamp,
    fall_detected: incoming.fall_detected,
  }
  if ((incoming as any).location != null) merged.location = (incoming as any).location
  for (const field of COALESCE_FIELDS) {
    if ((incoming as any)[field] != null) merged[field] = (incoming as any)[field]
  }
  return merged as BraceletReading
}
