/**
 * Pure helpers for the IWOWN B9 (no React Native or Expo imports, so the tests run under node):
 * the band's name with its short ID, and its record (from modules/iwown-band) as a BandDay.
 */
import type { BandDay } from '../drivers/types'
import { cleanPoint, type HistoryPoint } from '../../bands/history'

/** "B9 · 3F2A": the band's own name plus its short ID, unless the name already ends with it. */
export function iwownLabel(d: { name?: string | null; mac?: string | null }): string {
  const name = (d.name || '').trim() || 'B9'
  const tail = (d.mac || '').replace(/[^0-9A-Fa-f]/g, '').slice(-4).toUpperCase()
  if (!tail) return name
  return name.toUpperCase().replace(/[^0-9A-F]/g, '').endsWith(tail) ? name : `${name} · ${tail}`
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)
const within = (v: number | undefined, lo: number, hi: number) => (v != null && v >= lo && v <= hi ? v : undefined)

/** A live heart rate inside human range, else undefined. */
export const cleanHeartRate = (v: unknown) => within(num(v), 30, 220)

/**
 * The band's record as BandDay, keeping only values inside human ranges (the same bounds as the
 * VB10's adapter) that carry their time. Times are ISO instants.
 */
export function toBandDay(raw: Record<string, unknown>): BandDay {
  const day: BandDay = {}
  const steps = num(raw.steps)
  if (steps != null && steps > 0) {
    day.steps = Math.round(steps)
    day.distanceKm = num(raw.distanceKm)
    day.calories = num(raw.calories)
  }
  const hr = within(num(raw.lastHeartRate), 30, 220)
  if (hr != null && str(raw.lastHeartTime)) { day.lastHeartRate = hr; day.lastHeartTime = str(raw.lastHeartTime) }
  const sys = within(num(raw.lastSystolic), 70, 250)
  const dia = within(num(raw.lastDiastolic), 40, 150)
  if (sys != null && dia != null && sys > dia && str(raw.lastBpTime)) {
    day.lastSystolic = sys; day.lastDiastolic = dia; day.lastBpTime = str(raw.lastBpTime)
  }
  const spo2 = within(num(raw.lastSpo2), 70, 100)
  if (spo2 != null && str(raw.lastSpo2Time)) { day.lastSpo2 = spo2; day.lastSpo2Time = str(raw.lastSpo2Time) }
  const t = within(num(raw.lastTemperature), 30, 43)
  if (t != null && str(raw.lastTemperatureTime)) {
    day.lastTemperature = Math.round(t * 10) / 10; day.lastTemperatureTime = str(raw.lastTemperatureTime)
  }
  // Every stored minute with a vital (yesterday and today), for useBraceletDevice to save in full.
  if (Array.isArray(raw.history)) {
    day.history = (raw.history as Record<string, unknown>[])
      .map((h) => cleanPoint({
        at: str(h?.at) ?? '',
        heart_rate: num(h?.heartRate), systolic: num(h?.systolic), diastolic: num(h?.diastolic),
        spo2: num(h?.spo2), body_temperature: num(h?.temperature),
      }))
      .filter((p): p is HistoryPoint => p != null)
  }
  return day
}
