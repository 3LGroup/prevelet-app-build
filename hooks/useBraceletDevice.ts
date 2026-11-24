import { useCallback, useEffect, useRef, useState } from 'react'
import { H59Device } from '../lib/ble/H59Device'
import { VeepooBand } from '../lib/ble/veepoo/VeepooBand'
import { processBraceletReading, type DeviceReadingInput } from '../lib/bracelet-ingest'
import { supabase } from '../lib/supabase'
import { useSettingsStore, type BandKind } from '../stores/settingsStore'
import type { Patient } from '../types/database'

const LOW_BATTERY_PCT = 20
/** A live value older than this is not sent again (one re-armed test is 3 min apart). */
const FRESH_MS = 210_000
/** How often the band's stored history (steps, sleep) is read. */
const SYNC_MS = 30 * 60_000

/**
 * Connects the paired band over Bluetooth and feeds its readings into the same
 * pipeline as every other source (lib/bracelet-ingest). Native only.
 *
 * Two bands, one shape (settingsStore.pairedBandKind):
 *   - 'veepoo': the VB10 (MF91 PRO), through Veepoo's SDK (lib/ble/veepoo). Heart
 *     rate, SpO2 and skin temperature live; steps and last night's sleep from the
 *     band's history every 30 min; battery with charging state.
 *   - 'h59': the older H59 band (lib/ble/H59Device), heart rate and battery.
 *
 * connect -> battery + live values -> every intervalMs, the fresh values go out as
 * one bracelet_reading (which drives the dashboard, notices and caregivers).
 */
export type ConnState = 'idle' | 'connecting' | 'connected' | 'error'

interface Options {
  patient: Patient | null
  intervalMs?: number
  onReadingGenerated?: () => void
}

/** What one band can do, so the reconnect / push logic is written once. */
interface BandDriver {
  connect(): Promise<string>
  onDisconnected(cb: () => void): void
  readBattery(): Promise<{ levelPct: number; charging: boolean } | null>
  startVitals(cb: (v: Partial<Record<'heart_rate' | 'spo2' | 'body_temperature', number>>) => void): Promise<() => void>
  syncDay?(): Promise<{ steps?: number; distanceKm?: number; calories?: number; sleepMinutes?: number }>
  disconnect(): Promise<void>
}

function h59Driver(): BandDriver {
  const d = new H59Device()
  return {
    connect: () => d.connect('h59'),
    onDisconnected: (cb) => d.onDisconnected(() => cb()),
    readBattery: async () => { try { return await d.readBattery() } catch { return null } },
    startVitals: async (cb) => d.streamHeartRate((bpm) => cb({ heart_rate: bpm })),
    disconnect: () => d.disconnect(),
  }
}

function veepooDriver(mac: string | null, name: string | null): BandDriver {
  let off: (() => void) | null = null
  return {
    connect: async () => {
      const found = await VeepooBand.find({ mac: mac ?? undefined, timeoutMs: 15000 })
      await VeepooBand.connect(found.mac)
      return found.name || name || 'VB10'
    },
    onDisconnected: (cb) => {
      off?.()
      off = VeepooBand.onConnectionChange((connected) => { if (!connected) cb() })
    },
    readBattery: () => VeepooBand.readBattery(),
    startVitals: (cb) => VeepooBand.startVitals((v) => cb({
      ...(v.heartRate != null ? { heart_rate: v.heartRate } : {}),
      ...(v.spo2 != null ? { spo2: v.spo2 } : {}),
      ...(v.temperature != null ? { body_temperature: v.temperature } : {}),
    })),
    syncDay: () => VeepooBand.syncDay(),
    disconnect: async () => { off?.(); off = null; await VeepooBand.disconnect() },
  }
}

function makeDriver(kind: BandKind | null, mac: string | null, name: string | null): BandDriver {
  return kind === 'veepoo' && VeepooBand.available() ? veepooDriver(mac, name) : h59Driver()
}

type LiveKey = 'heart_rate' | 'spo2' | 'body_temperature'

export function useBraceletDevice({ patient, intervalMs = 60000, onReadingGenerated }: Options) {
  const [state, setState] = useState<ConnState>('idle')
  const [bpm, setBpm] = useState<number | null>(null)
  const [battery, setBattery] = useState<{ levelPct: number; charging: boolean } | null>(null)
  const [deviceName, setDeviceName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const deviceRef = useRef<BandDriver | null>(null)
  const stopLiveRef = useRef<(() => void) | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const syncRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const liveRef = useRef<Partial<Record<LiveKey, { v: number; at: number }>>>({})
  const sentAtRef = useRef(0)
  const lastDayRef = useRef<{ steps?: number; sleep?: number }>({})
  const batteryRef = useRef<number | null>(null)
  const patientRef = useRef(patient)
  const onGenRef = useRef(onReadingGenerated)
  useEffect(() => { patientRef.current = patient }, [patient])
  useEffect(() => { onGenRef.current = onReadingGenerated }, [onReadingGenerated])

  // Band battery (V1 push #6): the server sends ONE "time to charge" notice to
  // the wearer and every caregiver at 20 %, and re-arms once the band is back
  // above 25 % (band_battery_seen). The phone only reports the level; while
  // charging it reports only a level that re-arms the notice.
  const checkBattery = useCallback(async (level: number, charging: boolean) => {
    batteryRef.current = Math.round(level)
    if (!patientRef.current || (charging && level <= LOW_BATTERY_PCT + 5)) return
    try { await supabase.rpc('report_band_battery', { p_pct: Math.round(level) }) } catch { /* best-effort */ }
  }, [])

  const send = useCallback(async (input: Omit<DeviceReadingInput, 'heart_rate'> & { heart_rate?: number | null }) => {
    const p = patientRef.current
    if (!p) return
    try {
      await processBraceletReading(p, { heart_rate: null, battery_pct: batteryRef.current, ...input })
      onGenRef.current?.()
    } catch (e) {
      console.error('[useBraceletDevice] push failed:', e)
    }
  }, [])

  /** The live values that are fresh and not yet sent, as one reading. */
  const pushReading = useCallback(async () => {
    const now = Date.now()
    const out: Partial<Record<LiveKey, number>> = {}
    for (const k of ['heart_rate', 'spo2', 'body_temperature'] as LiveKey[]) {
      const x = liveRef.current[k]
      if (x && now - x.at <= FRESH_MS && x.at > sentAtRef.current) out[k] = x.v
    }
    if (!Object.keys(out).length) return
    sentAtRef.current = now
    await send(out)
  }, [send])

  /** Steps and sleep from the band's history; sent only when they changed. */
  const syncDay = useCallback(async () => {
    const d = deviceRef.current
    if (!d?.syncDay) return
    const day = await d.syncDay()
    const steps = day.steps != null && day.steps > 0 ? day.steps : undefined
    const sleep = day.sleepMinutes != null && day.sleepMinutes > 0 ? day.sleepMinutes : undefined
    const last = lastDayRef.current
    if ((steps == null || steps === last.steps) && (sleep == null || sleep === last.sleep)) return
    lastDayRef.current = { steps: steps ?? last.steps, sleep: sleep ?? last.sleep }
    await send({
      steps: steps ?? null,
      distance_m: steps != null && day.distanceKm != null ? Math.round(day.distanceKm * 1000) : null,
      calories: steps != null && day.calories != null ? Math.round(day.calories) : null,
      sleep_minutes: sleep ?? null,
    })
  }, [send])

  // Auto-reconnect state
  const intendedRef = useRef(false) // true while the user wants to stay connected
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const attemptsRef = useRef(0)
  const establishRef = useRef<() => Promise<void>>(async () => {})

  const teardownConnection = useCallback(async () => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null }
    if (syncRef.current) { clearInterval(syncRef.current); syncRef.current = null }
    if (stopLiveRef.current) { stopLiveRef.current(); stopLiveRef.current = null }
    if (deviceRef.current) { try { await deviceRef.current.disconnect() } catch {} deviceRef.current = null }
    liveRef.current = {}
  }, [])

  const scheduleReconnect = useCallback(() => {
    if (!intendedRef.current) return
    const delay = Math.min(30000, 1000 * 2 ** attemptsRef.current) // 1s,2s,4s… capped 30s
    attemptsRef.current += 1
    setState('connecting')
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current)
    reconnectTimerRef.current = setTimeout(() => {
      establishRef.current().catch(() => scheduleReconnect())
    }, delay)
  }, [])

  // Establish a connection: scan/connect, wire disconnect→reconnect, battery, live values, timers.
  const establish = useCallback(async () => {
    await teardownConnection()
    const { pairedBandKind, pairedBandId, pairedBand } = useSettingsStore.getState()
    const device = makeDriver(pairedBandKind, pairedBandId, pairedBand)
    deviceRef.current = device
    setError(null)
    const name = await device.connect()
    setDeviceName(name)
    attemptsRef.current = 0 // reset backoff on success

    // Auto-reconnect on unexpected drop
    device.onDisconnected(() => {
      if (!intendedRef.current || deviceRef.current !== device) return
      setBpm(null)
      liveRef.current = {}
      teardownConnection().finally(() => scheduleReconnect())
    })

    const b = await device.readBattery()
    if (b) { setBattery(b); checkBattery(b.levelPct, b.charging) }

    stopLiveRef.current = await device.startVitals((v) => {
      const at = Date.now()
      for (const [k, val] of Object.entries(v) as [LiveKey, number][]) liveRef.current[k] = { v: val, at }
      if (v.heart_rate != null) setBpm(v.heart_rate)
    })
    setState('connected')

    intervalRef.current = setInterval(async () => {
      await pushReading()
      const nb = await device.readBattery()
      if (nb) { setBattery(nb); checkBattery(nb.levelPct, nb.charging) }
    }, intervalMs)

    if (device.syncDay) {
      syncDay().catch(() => {})
      syncRef.current = setInterval(() => { syncDay().catch(() => {}) }, SYNC_MS)
    }
  }, [teardownConnection, scheduleReconnect, pushReading, syncDay, checkBattery, intervalMs])

  useEffect(() => { establishRef.current = establish }, [establish])

  const disconnect = useCallback(async () => {
    intendedRef.current = false
    if (reconnectTimerRef.current) { clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null }
    attemptsRef.current = 0
    await teardownConnection()
    setState('idle')
    setBpm(null)
  }, [teardownConnection])

  const connect = useCallback(async () => {
    if (deviceRef.current) return
    intendedRef.current = true
    attemptsRef.current = 0
    setState('connecting')
    try {
      await establish()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      setState('error')
      await teardownConnection()
      scheduleReconnect() // keep retrying in the background
    }
  }, [establish, teardownConnection, scheduleReconnect])

  // cleanup on unmount
  useEffect(() => () => { intendedRef.current = false; void disconnect() }, [disconnect])

  return { state, bpm, battery, deviceName, error, connect, disconnect, pushReading, syncDay }
}

export default useBraceletDevice
