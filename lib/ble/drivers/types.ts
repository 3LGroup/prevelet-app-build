/**
 * One contract for every Bluetooth band, so a new band is one file in lib/ble/drivers plus one
 * line in its index — the live connection (hooks/useBraceletDevice), the Connect screen and the
 * ingest pipeline (lib/bracelet-ingest) never change for it.
 *
 * Pure types: no React Native import, so the search logic is unit-tested under Node.
 */

import type { HistoryPoint } from '../../bands/history'
import type { RawSleepNight, RawWorkout } from '../../bands/sleepWorkouts'

/** The band families the app can pair. Saved as settingsStore.pairedBandKind. */
export type BandKind = 'veepoo' | 'iwown' | 'jstyle' | 'h59'

/** The live values a band can send; the keys are bracelet_readings columns. */
export type LiveKey = 'heart_rate' | 'spo2' | 'body_temperature' | 'systolic' | 'diastolic'

/** What a band's own stored record gives for today (all optional: a band sends what it has). */
export interface BandDay {
  steps?: number
  distanceKm?: number
  calories?: number
  sleepMinutes?: number
  /** Last night's details (lib/bands/sleepWorkouts.ts RawSleepNight); the VB10 only. */
  sleepNight?: RawSleepNight
  /** Exercise sessions started on the band (RawWorkout[]); the VB10 only. */
  workouts?: RawWorkout[]
  // The latest value of each vital in the band's own record today, with its time: "HH:MM"
  // (phone time, today; the VB10) or an ISO instant (the B9).
  lastHeartRate?: number
  lastHeartTime?: string
  lastSystolic?: number
  lastDiastolic?: number
  lastBpTime?: string
  lastSpo2?: number
  lastSpo2Time?: string
  /** °C */
  lastTemperature?: number
  lastTemperatureTime?: string
  /**
   * Everything the band stored by itself (today and yesterday where it keeps them), saved in full
   * by useBraceletDevice (lib/bands/history.ts). When present, the latest values above are not
   * sent separately: they are in here.
   */
  history?: HistoryPoint[]
}

/** One live link to one band. */
export interface BandDriver {
  /** Find and connect the band; resolves to the name to show and save. */
  connect(): Promise<string>
  onDisconnected(cb: () => void): void
  readBattery(): Promise<{ levelPct: number; charging: boolean } | null>
  /** Start live values; resolves to the stop function. */
  startVitals(cb: (v: Partial<Record<LiveKey, number>>) => void): Promise<() => void>
  /** The band's stored record (steps, sleep, latest HR / BP). Absent when the band keeps none. */
  syncDay?(): Promise<BandDay>
  disconnect(): Promise<void>
}

/** A band that answered a search. */
export interface FoundBand {
  kind: BandKind
  /** The band's own address (MAC), so a reconnect finds that band only; null when it has none. */
  id: string | null
  /** The name to show and save, with its short ID where the family has one ("MF91 PRO · 3F2A"). */
  name: string
}

/** A family of bands: how to look for them, and how to drive one. */
export interface BandFamily {
  kind: BandKind
  /** True when this build and platform can talk to this family at all. */
  available(): boolean
  /** Every band of this family in range. Resolves [] when none answers; rejects on a real error. */
  search(timeoutMs: number): Promise<FoundBand[]>
  /** Connect once to check a found band answers, then let go (the Home screen owns the link). */
  verify(band: FoundBand): Promise<void>
  /** A driver for the saved band (`id` from FoundBand). */
  driver(id: string | null): BandDriver
}
